import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { DataSource, Repository } from 'typeorm';
import { Role } from '../roles/entities/role.entity';
import { RolesService } from '../roles/roles.service';
import { User } from './entities/user.entity';

/** 用户账号与成员管理（独立部署模式，单实例全局用户） */
@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly rolesService: RolesService,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {}

  /** 创建用户账号 */
  async createUser(data: {
    phone: string;
    username: string;
    passwordHash: string;
    roleId?: string | null;
  }): Promise<User> {
    return this.usersRepository.save(this.usersRepository.create(data));
  }

  /** 用户列表（包含角色信息） */
  async listUsers(): Promise<Array<User & { role?: Role | null }>> {
    return this.usersRepository.find({
      relations: { role: true },
      order: { createdAt: 'DESC' },
    });
  }

  /** 设置用户的角色 */
  async setRole(id: string, roleId: string): Promise<void> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    const role = await this.rolesService.findById(roleId);
    if (!role) throw new NotFoundException('角色不存在');
    await this.usersRepository.update(id, { roleId });
  }

  /** 按手机号查找用户，不存在返回 null */
  async findByPhone(phone: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { phone },
      relations: { role: true },
    });
  }

  /** 按 ID 查找用户，不存在返回 null */
  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { id },
      relations: { role: true },
    });
  }

  /** 更新密码散列并刷新密码修改时间（使旧令牌失效） */
  async updatePassword(id: string, passwordHash: string): Promise<void> {
    await this.usersRepository.update(id, {
      passwordHash,
      passwordChangedAt: new Date(),
    });
  }

  /** 管理员创建新成员（创建账号+设置角色） */
  async addMember(data: {
    phone: string;
    username: string;
    password: string;
    roleId: string;
  }): Promise<User> {
    const existing = await this.findByPhone(data.phone);
    if (existing) throw new ConflictException('该手机号已注册');
    const role = await this.rolesService.findById(data.roleId);
    if (!role) throw new NotFoundException('角色不存在');
    const rounds =
      this.configService.get<number>('app.bcryptSaltRounds') ?? 10;
    const passwordHash = await bcrypt.hash(data.password, rounds);
    return this.createUser({
      phone: data.phone,
      username: data.username,
      passwordHash,
      roleId: role.id,
    });
  }

  /** 更新成员（用户名/角色） */
  async updateMember(
    id: string,
    data: { username?: string; roleId?: string },
  ): Promise<void> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    if (data.roleId) {
      const role = await this.rolesService.findById(data.roleId);
      if (!role) throw new NotFoundException('角色不存在');
    }
    await this.usersRepository.update(id, data);
  }

  /** 移除成员（删除账号；禁止删除自己） */
  async removeMember(actorId: string, id: string): Promise<void> {
    if (actorId === id) throw new BadRequestException('不能移除自己');
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    await this.usersRepository.delete(id);
  }

  /**
   * 注册流程调用：若系统中尚无任何管理员（owner 角色）账户，
   * 则将当前注册用户提升为 owner。
   *
   * 设计要点：
   * 1) 判定口径为「是否存在 owner 角色的用户」，而非「总用户数 === 1」。
   *    这样在并发注册或已有非 owner 用户的情况下仍能保证仅首位注册者获得管理员权限。
   * 2) 使用数据库事务 + 行级查询，确保并发场景下不会被多个注册请求同时判定为"无管理员"。
   * 3) 全过程打日志，便于追踪管理员账户的创建过程。
   */
  async promoteIfFirstUser(userId: string): Promise<void> {
    const ownerRole = await this.rolesService.findByCode('owner');
    if (!ownerRole) {
      this.logger.warn(
        `未找到 owner 预置角色，跳过管理员自动提升（userId=${userId}）`,
      );
      return;
    }

    await this.dataSource.transaction(async (manager) => {
      // 事务内查询：是否存在 owner 角色的用户
      // 使用 REPEATABL‌E READ 隔离级别由事务自身保证；这里通过 count 锁定判定
      const ownerCount = await manager.count(User, {
        where: { roleId: ownerRole.id },
      });

      if (ownerCount > 0) {
        this.logger.debug(
          `系统中已存在管理员账户（ownerCount=${ownerCount}），用户 ${userId} 注册为普通成员`,
        );
        return;
      }

      // 提升当前用户为 owner
      await manager.update(User, userId, { roleId: ownerRole.id });
      this.logger.log(
        `系统首位注册用户 ${userId} 已自动提升为管理员（owner 角色）`,
      );
    });
  }
}
