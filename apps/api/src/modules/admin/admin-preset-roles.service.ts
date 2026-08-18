import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../organizations/entities/role.entity';
import { UpdatePresetRoleDto } from './dto/update-preset-role.dto';

/** 系统预置组织角色的平台级维护 */
@Injectable()
export class AdminPresetRolesService {
  constructor(
    @InjectRepository(Role)
    private readonly rolesRepository: Repository<Role>,
  ) {}

  /** 系统预置角色列表 */
  async listPresetRoles(): Promise<Role[]> {
    return this.rolesRepository.find({
      where: { system: true },
      order: { createdAt: 'ASC' },
    });
  }

  /** 更新预置角色的名称/描述/权限定义 */
  async updatePresetRole(id: string, dto: UpdatePresetRoleDto): Promise<Role> {
    const role = await this.rolesRepository.findOneBy({ id });
    if (!role || !role.system) {
      throw new NotFoundException('预设角色不存在');
    }
    if (role.code === 'owner' && !dto.permissions.includes('*')) {
      throw new BadRequestException('owner 角色必须保留全部权限');
    }
    await this.rolesRepository.update(id, {
      name: dto.name,
      description: dto.description ?? null,
      permissions: dto.permissions,
    });
    return this.rolesRepository.findOneBy({ id }) as Promise<Role>;
  }
}
