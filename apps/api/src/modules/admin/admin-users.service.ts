import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SystemRole, User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';

/** 平台侧用户管理：全量用户查询与系统角色分配 */
@Injectable()
export class AdminUsersService {
  constructor(private readonly usersService: UsersService) {}

  /** 全量用户列表 */
  async listUsers() {
    const users = await this.usersService.listUsers();
    return users.map((user) => ({
      id: user.id,
      phone: user.phone,
      username: user.username,
      systemRole: user.systemRole,
      createdAt: user.createdAt,
    }));
  }

  /** 设置用户系统角色（不允许取消自己的系统管理员角色） */
  async setSystemRole(
    actor: User,
    userId: string,
    systemRole: SystemRole,
  ): Promise<void> {
    const user = await this.usersService.findById(userId);
    if (!user) throw new NotFoundException('用户不存在');

    if (
      userId === actor.id &&
      actor.systemRole === SystemRole.ADMIN &&
      systemRole !== SystemRole.ADMIN
    ) {
      throw new BadRequestException('不能取消自己的系统管理员角色');
    }
    await this.usersService.updateSystemRole(userId, systemRole);
  }
}
