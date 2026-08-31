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
