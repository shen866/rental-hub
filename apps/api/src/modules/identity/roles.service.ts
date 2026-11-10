import { RolePermissionHistory } from './entities/role-permission-history.entity';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { ListRolesQueryDto } from './dto/list-roles-query.dto';
import { User } from './entities/user.entity';
import { Role } from './entities/role.entity';
import { PERMISSIONS } from './permissions.constants';
import { AuditService } from '../audit';

/** 角色管理：系统预置角色 + 自定义角色（独立部署，全局角色） */
type SystemRolePreset = Pick<
  Role,
  'code' | 'name' | 'description' | 'permissions' | 'system'
>;

/** 系统预置角色定义（owner / manager / readonly，仅缺失时播种） */
const SYSTEM_ROLE_PRESETS: SystemRolePreset[] = [
  {
    code: 'owner',
    name: '所有者',
    description: '全部系统权限',
    permissions: ['*'],
    system: true,
  },
  {
    code: 'manager',
    name: '管家',
    description: '房源、签约、抄表、退租、工单与收款登记',
    permissions: [
      PERMISSIONS.APARTMENT_VIEW,
      PERMISSIONS.APARTMENT_MANAGE,
      PERMISSIONS.ROOM_VIEW,
      PERMISSIONS.ROOM_MANAGE,
      PERMISSIONS.LEASE_VIEW,
      PERMISSIONS.LEASE_MANAGE,
      PERMISSIONS.BILL_VIEW,
      PERMISSIONS.BILL_MANAGE,
      PERMISSIONS.DEPOSIT_VIEW,
      PERMISSIONS.DEPOSIT_MANAGE,
      PERMISSIONS.WORK_ORDER_VIEW,
      PERMISSIONS.WORK_ORDER_MANAGE,
      PERMISSIONS.REMINDER_VIEW,
      PERMISSIONS.IMPORT_MANAGE,
    ],
    system: true,
  },
  {
    code: 'finance',
    name: '财务',
    description: '账单、收付款、押金与对账，不可修改合同条款',
    permissions: [
      PERMISSIONS.APARTMENT_VIEW,
      PERMISSIONS.ROOM_VIEW,
      PERMISSIONS.LEASE_VIEW,
      PERMISSIONS.MASTER_LEASE_VIEW,
      PERMISSIONS.BILL_VIEW,
      PERMISSIONS.BILL_MANAGE,
      PERMISSIONS.BILL_VOID,
      PERMISSIONS.BILL_WRITE_OFF,
      PERMISSIONS.DEPOSIT_VIEW,
      PERMISSIONS.DEPOSIT_MANAGE,
      PERMISSIONS.EXPENSE_VIEW,
      PERMISSIONS.EXPENSE_MANAGE,
      PERMISSIONS.LEDGER_VIEW,
      PERMISSIONS.REMINDER_VIEW,
      PERMISSIONS.IMPORT_MANAGE,
    ],
    system: true,
  },
  {
    code: 'readonly',
    name: '只读成员',
    description: '查看公寓、房间、租约、账单',
    permissions: [
      PERMISSIONS.APARTMENT_VIEW,
      PERMISSIONS.ROOM_VIEW,
      PERMISSIONS.LEASE_VIEW,
      PERMISSIONS.BILL_VIEW,
      PERMISSIONS.DEPOSIT_VIEW,
      PERMISSIONS.INVESTMENT_VIEW,
    ],
    system: true,
  },
];

@Injectable()
export class RolesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    @InjectRepository(Role)
    private readonly rolesRepository: Repository<Role>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly auditService: AuditService,
  ) {}

  /** 应用启动时确保预置角色存在 */
  async onApplicationBootstrap(): Promise<void> {
    await this.ensureSystemRoles();
  }

  /** 启动时同步系统角色，确保高风险权限不会残留在旧角色定义中。 */
  async ensureSystemRoles(): Promise<void> {
    for (const preset of SYSTEM_ROLE_PRESETS) {
      const existing = await this.rolesRepository.findOneBy({
        code: preset.code,
      });
      await this.rolesRepository.save(
        existing
          ? { ...existing, ...preset }
          : this.rolesRepository.create(preset),
      );
    }
    this.logger.log('系统预置角色已就绪');
  }

  /** 分页列出全部角色（系统预置 + 自定义，可按名称/编码搜索） */
  async listRoles(query: ListRolesQueryDto): Promise<PaginatedResult<Role>> {
    const keyword = query.keyword;
    const where = keyword
      ? [{ name: ILike(`%${keyword}%`) }, { code: ILike(`%${keyword}%`) }]
      : {};
    return paginate(
      this.rolesRepository,
      { where, order: { createdAt: 'ASC' } },
      query.page,
      query.pageSize,
    );
  }

  /** 按编码查找角色 */
  async findByCode(code: string): Promise<Role | null> {
    return this.rolesRepository.findOneBy({ code });
  }

  /** 按 ID 查找角色 */
  async findById(id: string): Promise<Role | null> {
    return this.rolesRepository.findOneBy({ id });
  }

  /** 创建自定义角色 */
  async createRole(
    data: {
      name: string;
      description?: string;
      permissions: string[];
    },
    operatorId: string | null = null,
  ): Promise<Role> {
    this.assertPermissions(data.permissions);
    const role = await this.rolesRepository.save(
      this.rolesRepository.create({
        code: `custom_${Date.now()}`,
        name: data.name,
        description: data.description ?? null,
        permissions: data.permissions,
        system: false,
      }),
    );
    await this.auditService.record({
      action: 'role.create',
      actorId: operatorId,
      targetType: 'role',
      targetId: role.id,
      details: { permissions: role.permissions },
    });
    return role;
  }

  /** 更新自定义角色（系统角色不可修改） */
  async updateRole(
    id: string,
    data: { name?: string; description?: string; permissions?: string[] },
    operatorId: string | null = null,
  ): Promise<void> {
    if (data.permissions) this.assertPermissions(data.permissions);
    const role = await this.assertCustomRole(id, '修改');
    await this.rolesRepository.manager.transaction(async (manager) => {
      const current = await manager.getRepository(Role).findOneOrFail({
        where: { id: role.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (data.permissions)
        await manager.getRepository(RolePermissionHistory).save({
          roleId: id,
          operatorId,
          before: current.permissions,
          after: data.permissions,
          reason: '管理员更新角色权限',
        });
      await manager.getRepository(Role).update(id, data);
      await this.auditService.record(
        {
          action: 'role.update',
          actorId: operatorId,
          targetType: 'role',
          targetId: id,
          details: {
            name: data.name !== undefined,
            permissionsChanged: data.permissions !== undefined,
          },
        },
        manager,
      );
    });
  }

  /** 删除自定义角色（系统角色、仍有用户使用的角色不可删除） */
  async deleteRole(
    id: string,
    operatorId: string | null = null,
  ): Promise<void> {
    const role = await this.assertCustomRole(id, '删除');
    const activeUsers = await this.usersRepository.count({
      where: { roleId: role.id },
    });
    if (activeUsers > 0) {
      throw new BadRequestException('该角色下仍有活跃用户，无法删除');
    }
    await this.rolesRepository.delete(role.id);
    await this.auditService.record({
      action: 'role.delete',
      actorId: operatorId,
      targetType: 'role',
      targetId: id,
    });
  }

  /** 权限来源由后端统一提供；未知旧值不自动映射为更大权限。 */
  permissionCatalog() {
    return Object.values(PERMISSIONS);
  }

  /** 检查不修改任何配置，系统所有者的通配权限属于有效配置。 */
  async invalidPermissions() {
    const roles = await this.rolesRepository.find();
    const allowed: string[] = this.permissionCatalog();
    return roles.filter((role) =>
      role.permissions.some(
        (permission) =>
          !allowed.includes(permission) &&
          !(role.code === 'owner' && role.system && permission === '*'),
      ),
    );
  }

  /** 修复必须明确选择有效权限，保留旧配置和经办人。 */
  async repairPermissions(
    id: string,
    input: { permissions: string[]; reason: string },
    operatorId: string,
  ) {
    this.assertPermissions(input.permissions);
    if (!input.reason.trim()) throw new BadRequestException('请填写修复原因');
    return this.rolesRepository.manager.transaction(async (manager) => {
      const role = await manager
        .getRepository(Role)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!role) throw new NotFoundException('角色不存在');
      if (
        role.code === 'owner' ||
        !role.permissions.some(
          (permission) =>
            !(this.permissionCatalog() as string[]).includes(permission),
        )
      )
        throw new BadRequestException('该角色无需无效权限修复');
      await manager.getRepository(RolePermissionHistory).save({
        roleId: id,
        operatorId,
        before: role.permissions,
        after: input.permissions,
        reason: input.reason.trim(),
      });
      await manager
        .getRepository(Role)
        .update(id, { permissions: input.permissions });
      await this.auditService.record(
        {
          action: 'role.permissions.repair',
          actorId: operatorId,
          targetType: 'role',
          targetId: id,
          details: { reason: input.reason.trim() },
        },
        manager,
      );
      return { success: true };
    });
  }

  permissionHistory(roleId: string) {
    return this.rolesRepository.manager
      .getRepository(RolePermissionHistory)
      .find({ where: { roleId }, order: { createdAt: 'DESC' } });
  }

  private assertPermissions(permissions: string[]) {
    const allowed: string[] = this.permissionCatalog();
    if (permissions.some((permission) => !allowed.includes(permission)))
      throw new BadRequestException('包含无效权限，请从权限目录重新选择');
  }

  /** 校验角色存在、非系统角色 */
  private async assertCustomRole(id: string, action: string): Promise<Role> {
    const role = await this.rolesRepository.findOneBy({ id });
    if (!role) throw new NotFoundException('角色不存在');
    if (role.system) {
      throw new BadRequestException(`系统预置角色不可${action}`);
    }
    return role;
  }
}
