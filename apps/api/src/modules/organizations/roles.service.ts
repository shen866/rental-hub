import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OrgMember, OrgMemberStatus } from './entities/org-member.entity';
import { Role } from './entities/role.entity';
import { PERMISSIONS } from './permissions.constants';

/** 角色管理：系统预置角色 + 组织自定义角色 */
@Injectable()
export class RolesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    @InjectRepository(Role)
    private readonly rolesRepository: Repository<Role>,
    @InjectRepository(OrgMember)
    private readonly membersRepository: Repository<OrgMember>,
  ) {}

  /** 应用启动时确保预置角色存在 */
  async onApplicationBootstrap(): Promise<void> {
    await this.ensureSystemRoles();
  }

  /** 创建 owner、manager、readonly 三个系统预置角色（仅缺失时插入，不覆盖平台的修改） */
  async ensureSystemRoles(): Promise<void> {
    const presets: Array<
      Pick<Role, 'code' | 'name' | 'description' | 'permissions' | 'system'>
    > = [
      {
        code: 'owner',
        name: '所有者',
        description: '组织所有权限',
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

  /** 列出组织可用角色：系统预置 + 组织自定义 */
  async listRoles(organizationId: string): Promise<Role[]> {
    return this.rolesRepository.find({
      where: [{ system: true }, { organizationId }],
      order: { createdAt: 'ASC' },
    });
  }

  /** 按编码查找角色 */
  async findByCode(code: string): Promise<Role | null> {
    return this.rolesRepository.findOneBy({ code });
  }

  /** 按 ID 查找角色 */
  async findById(id: string): Promise<Role | null> {
    return this.rolesRepository.findOneBy({ id });
  }

  /** 创建组织自定义角色 */
  async createRole(
    organizationId: string,
    data: { name: string; description?: string; permissions: string[] },
  ): Promise<Role> {
    return this.rolesRepository.save(
      this.rolesRepository.create({
        code: `custom_${Date.now()}`,
        name: data.name,
        description: data.description ?? null,
        permissions: data.permissions,
        system: false,
        organizationId,
      }),
    );
  }

  /** 更新组织自定义角色（系统角色不可修改） */
  async updateRole(
    id: string,
    organizationId: string,
    data: { name?: string; description?: string; permissions?: string[] },
  ): Promise<void> {
    const role = await this.assertCustomRole(id, organizationId, '修改');
    await this.rolesRepository.update(role.id, data);
  }

  /** 删除组织自定义角色（系统角色、仍有活跃成员使用的角色不可删除） */
  async deleteRole(id: string, organizationId: string): Promise<void> {
    const role = await this.assertCustomRole(id, organizationId, '删除');
    const activeMembers = await this.membersRepository.count({
      where: { roleId: role.id, status: OrgMemberStatus.ACTIVE },
    });
    if (activeMembers > 0) {
      throw new BadRequestException('该角色下仍有活跃成员，无法删除');
    }
    await this.rolesRepository.delete(role.id);
  }

  /** 校验角色存在、非系统角色且属于当前组织 */
  private async assertCustomRole(
    id: string,
    organizationId: string,
    action: string,
  ): Promise<Role> {
    const role = await this.rolesRepository.findOneBy({ id });
    if (!role) throw new NotFoundException('角色不存在');
    if (role.system) {
      throw new BadRequestException(`系统预置角色不可${action}`);
    }
    if (role.organizationId !== organizationId) {
      throw new NotFoundException('角色不存在');
    }
    return role;
  }
}
