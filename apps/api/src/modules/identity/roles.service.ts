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
import {
  replaceRolePermissions,
  saveRoleWithPermissions,
} from './role-permissions';
import { User } from './entities/user.entity';
import { Role } from './entities/role.entity';
import {
  employeePermissionCatalog,
  permissionRequirements,
  PERMISSIONS,
} from './permissions.constants';
import { AuditService } from '../audit';

/** 角色管理：系统预置角色 + 自定义角色（独立部署，全局角色） */
type SystemRolePreset = Pick<
  Role,
  'code' | 'name' | 'description' | 'permissions' | 'system'
>;

/** 租房管家的下游租赁权限也是管理员运营权限的基础。 */
const operationsPermissions = [
  PERMISSIONS.APARTMENT_VIEW,
  PERMISSIONS.ROOM_VIEW,
  PERMISSIONS.LEASE_VIEW,
  PERMISSIONS.LEASE_MANAGE,
  PERMISSIONS.BILL_VIEW,
  PERMISSIONS.PAYMENT_COLLECT,
  PERMISSIONS.METER_RECORD,
  PERMISSIONS.DEPOSIT_VIEW,
  PERMISSIONS.BILL_MANAGE,
];
export const SYSTEM_ROLE_PRESETS: SystemRolePreset[] = [
  {
    code: 'owner',
    name: '所有者',
    description: '唯一所有者，拥有全部权限',
    permissions: ['*'],
    system: true,
  },
  {
    code: 'administrator',
    name: '管理员',
    description: '经营、财务与现场作业管理',
    system: true,
    permissions: [
      ...operationsPermissions,
      PERMISSIONS.APARTMENT_MANAGE,
      PERMISSIONS.ROOM_MANAGE,
      PERMISSIONS.CONTRACT_PHOTO_DELETE,

      PERMISSIONS.PAYMENT_REFUND,
      PERMISSIONS.CHECKOUT_VOID,
      PERMISSIONS.BILL_VOID,
      PERMISSIONS.BILL_WRITE_OFF,
      PERMISSIONS.CONTRACT_VOID,
      PERMISSIONS.METER_TRANSITION_CONFIRM,
      PERMISSIONS.LANDLORD_VIEW,
      PERMISSIONS.LANDLORD_MANAGE,
      PERMISSIONS.MASTER_LEASE_VIEW,
      PERMISSIONS.MASTER_LEASE_MANAGE,
      PERMISSIONS.EXPENSE_VIEW,
      PERMISSIONS.EXPENSE_MANAGE,
      PERMISSIONS.LEDGER_VIEW,
      PERMISSIONS.IMPORT_MANAGE,
      PERMISSIONS.MASTER_LEASE_EXIT,
      PERMISSIONS.WORK_ORDER_MANAGE,
      PERMISSIONS.WORK_ORDER_VIEW,
      PERMISSIONS.SETTINGS_MANAGE,
      PERMISSIONS.BILL_ADJUST,
      PERMISSIONS.EXPENSE_ADJUST,
      PERMISSIONS.DISBURSEMENT_PAY,
      PERMISSIONS.DISBURSEMENT_CORRECT,
      PERMISSIONS.WORK_ORDER_ACCEPT,
    ],
  },
  {
    code: 'operator',
    name: '租房管家',
    description: '租客签约、抄表、出账与收款',
    system: true,
    permissions: operationsPermissions,
  },
  {
    code: 'partner',
    name: '合伙人',
    description: '只读查看经营报表',
    system: true,
    permissions: [PERMISSIONS.LEDGER_VIEW],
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
    if (process.env.APARTMENT_MODE !== 'true') await this.ensureSystemRoles();
  }

  /** 启动时同步系统角色，确保高风险权限不会残留在旧角色定义中。 */
  async ensureSystemRoles(): Promise<void> {
    await this.rolesRepository.manager.transaction(async (manager) => {
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtext('rental_hub_system_roles'))",
      );
      for (const preset of SYSTEM_ROLE_PRESETS) {
        const existing = await manager
          .getRepository(Role)
          .findOneBy({ code: preset.code });
        await saveRoleWithPermissions(manager, { ...existing, ...preset });
      }
    });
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
    data.permissions = this.normalizePermissions(data.permissions);
    return this.rolesRepository.manager.transaction(async (manager) => {
      const role = await saveRoleWithPermissions(manager, {
        code: `custom_${Date.now()}`,
        name: data.name,
        description: data.description ?? null,
        permissions: data.permissions,
        system: false,
      });
      await this.auditService.record(
        {
          action: 'role.create',
          actorId: operatorId,
          targetType: 'role',
          targetId: role.id,
          details: { permissions: role.permissions },
        },
        manager,
      );
      return role;
    });
  }

  /** 更新自定义角色（系统角色不可修改） */
  async updateRole(
    id: string,
    data: { name?: string; description?: string; permissions?: string[] },
    operatorId: string | null = null,
  ): Promise<void> {
    if (data.permissions)
      data.permissions = this.normalizePermissions(data.permissions);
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
          reason: '所有者更新角色权限',
        });
      const { permissions, ...fields } = data;
      if (permissions) await replaceRolePermissions(manager, id, permissions);
      await manager
        .getRepository(Role)
        .update(id, { ...fields, updatedAt: new Date() });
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
      where: [{ roleId: role.id }, { additionalRoles: { id: role.id } }],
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
    return employeePermissionCatalog;
  }

  /** 检查不修改任何配置，系统所有者的通配权限属于有效配置。 */
  async invalidPermissions() {
    const roles = await this.rolesRepository.find();
    const allowed: string[] = this.permissionCatalog();
    return roles.filter(
      (role) =>
        !role.system &&
        role.permissions.some((permission) => !allowed.includes(permission)),
    );
  }

  /** 修复必须明确选择有效权限，保留旧配置和经办人。 */
  async repairPermissions(
    id: string,
    input: { permissions: string[]; reason: string },
    operatorId: string,
  ) {
    const permissions = this.normalizePermissions(input.permissions);
    if (!input.reason.trim()) throw new BadRequestException('请填写修复原因');
    return this.rolesRepository.manager.transaction(async (manager) => {
      const role = await manager
        .getRepository(Role)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!role) throw new NotFoundException('角色不存在');
      if (
        role.system ||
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
        after: permissions,
        reason: input.reason.trim(),
      });
      await replaceRolePermissions(manager, id, permissions);
      await manager.getRepository(Role).update(id, { updatedAt: new Date() });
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

  /** 仅允许可分配权限，并补足所需的读取权限。 */
  normalizePermissions(permissions: string[]) {
    const allowed: string[] = this.permissionCatalog();
    if (permissions.some((permission) => !allowed.includes(permission)))
      throw new BadRequestException('包含无效权限，请从权限目录重新选择');
    return [
      ...new Set(
        permissions.flatMap((code) => [
          code,
          ...(permissionRequirements[code] ?? []),
        ]),
      ),
    ];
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
