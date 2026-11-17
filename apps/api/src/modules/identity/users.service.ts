import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, IsNull, Repository } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { hashPassword } from '../../common/utils/password.util';
import { AuditService } from '../audit';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { toUserResponse, UserResponseDto } from './dto/user-response.dto';
import { RolesService } from './roles.service';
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
    private readonly auditService: AuditService,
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

  /** 分页列出用户（包含角色信息，可按用户名/手机号搜索） */
  async listUsers(query: ListUsersQueryDto): Promise<PaginatedResult<User>> {
    const keyword = query.keyword;
    const where = keyword
      ? [{ username: ILike(`%${keyword}%`) }, { phone: ILike(`%${keyword}%`) }]
      : {};
    return paginate(
      this.usersRepository,
      { where, relations: { role: true }, order: { createdAt: 'DESC' } },
      query.page,
      query.pageSize,
    );
  }

  /** 工单流转只允许选择未停用成员，不暴露手机号等账号信息。 */
  listActiveOptions() {
    return this.usersRepository.find({
      select: { id: true, username: true },
      where: { disabledAt: IsNull() },
      order: { username: 'ASC' },
    });
  }

  findByPhone(phone: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { phone },
      relations: { role: true },
    });
  }

  findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { id },
      relations: { role: true },
    });
  }

  /** 仅认证流程显式加载密码散列。 */
  findByPhoneForAuth(phone: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .leftJoinAndSelect('user.role', 'role')
      .where('user.phone = :phone', { phone })
      .getOne();
  }

  /** 仅改密流程显式加载密码散列。 */
  findByIdForAuth(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .leftJoinAndSelect('user.role', 'role')
      .where('user.id = :id', { id })
      .getOne();
  }

  /** 更新密码散列并刷新密码修改时间（使旧令牌失效） */
  async updatePassword(id: string, passwordHash: string): Promise<void> {
    await this.usersRepository.update(id, {
      passwordHash,
      passwordChangedAt: new Date(),
    });
  }

  /** 管理员创建新成员（创建账号+设置角色） */
  async addMember(
    data: {
      phone: string;
      username: string;
      password: string;
      roleId: string;
    },
    actorId: string,
  ): Promise<UserResponseDto> {
    const existing = await this.findByPhone(data.phone);
    if (existing) throw new ConflictException('该手机号已注册');
    const role = await this.rolesService.findById(data.roleId);
    if (!role) throw new NotFoundException('角色不存在');
    const passwordHash = await hashPassword(data.password, this.configService);
    const user = await this.createUser({
      phone: data.phone,
      username: data.username,
      passwordHash,
      roleId: role.id,
    });
    await this.auditService.record({
      action: 'member.create',
      actorId,
      targetType: 'user',
      targetId: user.id,
      details: { roleId: role.id },
    });
    return toUserResponse({ ...user, role });
  }

  /** 更新成员用户名、角色或停用状态。 */
  async updateMember(
    actorId: string,
    id: string,
    data: { username?: string; roleId?: string; disabled?: boolean },
  ): Promise<void> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    if (data.roleId) {
      const role = await this.rolesService.findById(data.roleId);
      if (!role) throw new NotFoundException('角色不存在');
    }
    const { disabled, ...profile } = data;
    await this.usersRepository.update(id, {
      ...profile,
      ...(disabled === undefined
        ? {}
        : { disabledAt: disabled ? new Date() : null }),
    });
    await this.auditService.record({
      action: 'member.update',
      actorId,
      targetType: 'user',
      targetId: id,
      details: {
        username: data.username !== undefined,
        roleId: data.roleId,
        disabled: data.disabled,
      },
    });
  }

  /** 移除成员（删除账号；禁止删除自己） */
  async removeMember(actorId: string, id: string): Promise<void> {
    if (actorId === id) throw new BadRequestException('不能移除自己');
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    await this.usersRepository.delete(id);
    await this.auditService.record({
      action: 'member.remove',
      actorId,
      targetType: 'user',
      targetId: id,
    });
  }
}
