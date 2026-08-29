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
import { Repository } from 'typeorm';
import { Role } from '../roles/entities/role.entity';
import { RolesService } from '../roles/roles.service';
import { User } from './entities/user.entity';

/** 用户账号与成员管理（私有部署模式，管理员通过系统内部添加成员） */
@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly rolesService: RolesService,
    private readonly configService: ConfigService,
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
}
