import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { Role } from './entities/role.entity';
import { PERMISSIONS } from './permissions.constants';

/** 角色管理：系统预置角色 + 自定义角色（独立部署，全局角色） */
@Injectable()
export class RolesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    @InjectRepository(Role)
    private readonly rolesRepository: Repository<Role>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  /** 应用启动时确保预置角色存在 */
  async onApplicationBootstrap(): Promise<void> {
    await this.ensureSystemRoles();
    await this.ensureRoleTemplates();
  }

  /** 创建 owner、manager、readonly 三个系统预置角色（仅缺失时插入） */
  async ensureSystemRoles(): Promise<void> {
    const presets: Array<
      Pick<Role, 'code' | 'name' | 'description' | 'permissions' | 'system'>
    > = [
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
        description: '管理公寓、房间、租约、账单',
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
        ],
        system: true,
      },
    ];
    for (const preset of presets) {
      const existing = await this.rolesRepository.findOneBy({
        code: preset.code,
      });
      if (!existing) {
        await this.rolesRepository.save(this.rolesRepository.create(preset));
      }
    }
    this.logger.log('系统预置角色已就绪');
  }

  /** 创建角色分工模板（F-22：仅缺失时插入；权限组合按合理分工预设） */
  async ensureRoleTemplates(): Promise<void> {
    const templates: Array<
      Pick<Role, 'code' | 'name' | 'description' | 'permissions'>
    > = [
      {
        code: 'tpl_rent_collector',
        name: '收租专员',
        description: '账单查看与收款登记',
        permissions: [
          PERMISSIONS.APARTMENT_VIEW,
          PERMISSIONS.ROOM_VIEW,
          PERMISSIONS.LEASE_VIEW,
          PERMISSIONS.BILL_VIEW,
          PERMISSIONS.BILL_MANAGE,
        ],
      },
      {
        code: 'tpl_lease_agent',
        name: '签约管家',
        description: '公寓/房间/租约签约管理',
        permissions: [
          PERMISSIONS.APARTMENT_VIEW,
          PERMISSIONS.APARTMENT_MANAGE,
          PERMISSIONS.ROOM_VIEW,
          PERMISSIONS.ROOM_MANAGE,
          PERMISSIONS.LEASE_VIEW,
          PERMISSIONS.LEASE_MANAGE,
          PERMISSIONS.DEPOSIT_VIEW,
          PERMISSIONS.DEPOSIT_MANAGE,
          PERMISSIONS.LANDLORD_VIEW,
          PERMISSIONS.MASTER_LEASE_VIEW,
        ],
      },
      {
        code: 'tpl_finance',
        name: '财务',
        description: '账单/押金/应付/台账',
        permissions: [
          PERMISSIONS.APARTMENT_VIEW,
          PERMISSIONS.ROOM_VIEW,
          PERMISSIONS.LEASE_VIEW,
          PERMISSIONS.BILL_VIEW,
          PERMISSIONS.BILL_MANAGE,
          PERMISSIONS.DEPOSIT_VIEW,
          PERMISSIONS.DEPOSIT_MANAGE,
          PERMISSIONS.LANDLORD_VIEW,
          PERMISSIONS.MASTER_LEASE_VIEW,
          PERMISSIONS.EXPENSE_VIEW,
          PERMISSIONS.EXPENSE_MANAGE,
          PERMISSIONS.LEDGER_VIEW,
        ],
      },
      {
        code: 'tpl_readonly',
        name: '只读',
        description: '全部业务数据只读',
        permissions: [
          PERMISSIONS.APARTMENT_VIEW,
          PERMISSIONS.ROOM_VIEW,
          PERMISSIONS.LEASE_VIEW,
          PERMISSIONS.BILL_VIEW,
          PERMISSIONS.DEPOSIT_VIEW,
          PERMISSIONS.LANDLORD_VIEW,
          PERMISSIONS.MASTER_LEASE_VIEW,
          PERMISSIONS.EXPENSE_VIEW,
          PERMISSIONS.LEDGER_VIEW,
        ],
      },
    ];
    for (const template of templates) {
      const existing = await this.rolesRepository.findOneBy({
        code: template.code,
      });
      if (!existing) {
        await this.rolesRepository.save(
          this.rolesRepository.create({
            ...template,
            system: true,
            isTemplate: true,
          }),
        );
      }
    }
  }

  /** 列出全部角色（系统预置 + 自定义） */
  async listRoles(): Promise<Role[]> {
    return this.rolesRepository.find({ order: { createdAt: 'ASC' } });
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
  async createRole(data: {
    name: string;
    description?: string;
    permissions: string[];
  }): Promise<Role> {
    return this.rolesRepository.save(
      this.rolesRepository.create({
        code: `custom_${Date.now()}`,
        name: data.name,
        description: data.description ?? null,
        permissions: data.permissions,
        system: false,
      }),
    );
  }

  /** 从分工模板克隆创建自定义角色（F-22）：可覆盖名称/描述/增删权限 */
  async cloneTemplate(
    code: string,
    overrides?: { name?: string; description?: string; permissions?: string[] },
  ): Promise<Role> {
    const template = await this.rolesRepository.findOneBy({ code });
    if (!template || !template.isTemplate) {
      throw new NotFoundException('角色模板不存在');
    }
    return this.rolesRepository.save(
      this.rolesRepository.create({
        code: `custom_${Date.now()}`,
        name: overrides?.name ?? `${template.name}（克隆）`,
        description: overrides?.description ?? `从模板「${template.name}」克隆`,
        permissions: overrides?.permissions ?? [...template.permissions],
        system: false,
      }),
    );
  }

  /** 更新自定义角色（系统角色不可修改） */
  async updateRole(
    id: string,
    data: { name?: string; description?: string; permissions?: string[] },
  ): Promise<void> {
    const role = await this.assertCustomRole(id, '修改');
    await this.rolesRepository.update(role.id, data);
  }

  /** 删除自定义角色（系统角色、仍有用户使用的角色不可删除） */
  async deleteRole(id: string): Promise<void> {
    const role = await this.assertCustomRole(id, '删除');
    const activeUsers = await this.usersRepository.count({
      where: { roleId: role.id },
    });
    if (activeUsers > 0) {
      throw new BadRequestException('该角色下仍有活跃用户，无法删除');
    }
    await this.rolesRepository.delete(role.id);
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
