import { businessContext } from '../../shared/database/business-context';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, ILike, IsNull, Repository } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { hashPassword, verifyPassword } from '../../common/utils/password.util';
import { AuditService } from '../audit';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { toUserResponse, UserResponseDto } from './dto/user-response.dto';
import { Role } from './entities/role.entity';
import { AddMemberDto } from './dto/add-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { User } from './entities/user.entity';

/** 用户账号与成员管理（私有部署模式，管理员通过系统内部添加成员） */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  /** 分页列出用户（包含角色信息，可按账号/姓名/手机号搜索） */
  async listUsers(query: ListUsersQueryDto): Promise<PaginatedResult<User>> {
    const keyword = query.keyword;
    const where = keyword
      ? [
          { account: ILike(`%${keyword}%`) },
          { username: ILike(`%${keyword}%`) },
          { phone: ILike(`%${keyword}%`) },
        ]
      : {};
    return paginate(
      this.usersRepository,
      {
        where,
        relations: { role: true, additionalRoles: true },
        order: { createdAt: 'DESC' },
      },
      query.page,
      query.pageSize,
    );
  }

  /** 工单流转只允许选择未停用成员，不暴露手机号等账号信息。 */
  listActiveOptions() {
    const current = businessContext.getStore();
    if (current)
      return this.usersRepository.manager.query<
        { id: string; username: string }[]
      >(
        `SELECT u.id,u.username FROM users u JOIN apartment_members m ON m."userId"=u.id WHERE m."apartmentId"=$1 AND m."disabledAt" IS NULL AND m."endedAt" IS NULL AND u."disabledAt" IS NULL ORDER BY u.username,u.id`,
        [current.apartmentId],
      );
    return this.usersRepository.find({
      select: { id: true, username: true },
      where: { disabledAt: IsNull() },
      order: { username: 'ASC' },
    });
  }

  findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({
      select: {
        id: true,
        account: true,
        username: true,
        phone: true,
        roleId: true,
        disabledAt: true,
        passwordChangedAt: true,
        sessionVersion: true,
        createdAt: true,
        updatedAt: true,
      },
      where: { id },
      relations: { role: true, additionalRoles: true },
    });
  }

  /** 仅认证流程显式加载密码散列。 */
  findByAccountForAuth(account: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect(['user.passwordHash', 'user.sessionVersion'])
      .leftJoinAndSelect('user.role', 'role')
      .leftJoinAndSelect('user.additionalRoles', 'additionalRoles')
      .where('user.account = :account', { account })
      .andWhere('"user"."activatedAt" IS NOT NULL')
      .getOne();
  }

  /** 仅改密流程显式加载密码散列。 */
  findByIdForAuth(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect(['user.passwordHash', 'user.sessionVersion'])
      .leftJoinAndSelect('user.role', 'role')
      .leftJoinAndSelect('user.additionalRoles', 'additionalRoles')
      .where('user.id = :id', { id })
      .getOne();
  }

  async updateProfile(id: string, username: string, phone?: string | null) {
    await this.usersRepository.update(id, { username: username.trim(), phone });
  }

  /** 仅在核对原密码期间账号状态未变化时更新，避免并发改密覆盖先提交的新密码。 */
  async updatePassword(
    id: string,
    passwordHash: string,
    sessionVersion: number,
  ): Promise<void> {
    const criteria = { id, sessionVersion, disabledAt: IsNull() };
    const changes = {
      passwordHash,
      passwordChangedAt: new Date(),
      sessionVersion: sessionVersion + 1,
    };
    const result =
      process.env.APARTMENT_MODE === 'true'
        ? await this.usersRepository.manager.transaction(async (manager) => {
            const updated = await manager.update(User, criteria, changes);
            if (updated.affected)
              await manager.query(
                'DELETE FROM account_tokens WHERE "userId"=$1',
                [id],
              );
            return updated;
          })
        : await this.usersRepository.update(criteria, changes);
    if (!result.affected)
      throw new UnauthorizedException('账号状态已变化，请重新登录');
  }

  /** 创建成员、分配角色和记录经办人在同一事务内提交。 */
  async addMember(
    data: AddMemberDto,
    actorId: string,
  ): Promise<UserResponseDto> {
    const passwordHash = await hashPassword(data.password, this.configService);
    return this.withTeamManager(actorId, async (manager) => {
      const role = await this.assignableRole(manager, data.roleId);
      const additionalRoles = await this.additionalRoles(
        manager,
        role,
        data.additionalRoleIds ?? [],
      );
      if (await manager.existsBy(User, { account: data.account }))
        throw new ConflictException('该账号已注册');
      const user = await manager.save(
        User,
        manager.create(User, {
          account: data.account,
          phone: data.phone ?? null,
          username: data.username,
          passwordHash,
          additionalRoles,
          roleId: role.id,
        }),
      );
      await this.auditService.record(
        {
          action: 'member.create',
          actorId,
          targetType: 'user',
          targetId: user.id,
          details: {
            roleId: role.id,
            additionalRoleIds: additionalRoles.map((role) => role.id),
          },
        },
        manager,
      );
      return toUserResponse({ ...user, role });
    });
  }

  /** 在修改前同时校验现有岗位和拟分配岗位。 */
  async updateMember(actorId: string, id: string, data: UpdateMemberDto) {
    return this.withTeamManager(actorId, async (manager) => {
      const member = await this.managedMember(manager, id);
      const priorRoleIds = [
        member.roleId,
        ...(member.additionalRoles ?? []).map((role) => role.id),
      ];
      const { disabled, roleId, username } = data;
      if (roleId !== undefined || data.additionalRoleIds !== undefined) {
        const role = await this.assignableRole(
          manager,
          roleId ?? member.roleId!,
        );
        member.role = role;
        member.roleId = role.id;
        member.additionalRoles = await this.additionalRoles(
          manager,
          role,
          data.additionalRoleIds ?? [],
        );
      }
      await manager.save(User, {
        ...member,
        ...(username !== undefined && { username }),
        ...(roleId !== undefined && { roleId }),
        ...(disabled !== undefined && {
          disabledAt: disabled ? new Date() : null,
        }),
      });
      if (disabled && !member.disabledAt)
        await manager.increment(User, { id }, 'sessionVersion', 1);
      await this.auditService.record(
        {
          action: 'member.update',
          actorId,
          targetType: 'user',
          targetId: id,
          details: {
            priorRoleIds,
            roleIds: [
              member.roleId,
              ...(member.additionalRoles ?? []).map((role) => role.id),
            ],
            disabled,
          },
        },
        manager,
      );
    });
  }

  /** 删除账号时核验所有者身份及目标岗位，并与审计一并提交。 */
  async removeMember(actorId: string, id: string) {
    return this.withTeamManager(actorId, async (manager) => {
      if (actorId === id) throw new BadRequestException('不能移除自己');
      await this.managedMember(manager, id);
      await manager.delete(User, id);
      await this.auditService.record(
        { action: 'member.remove', actorId, targetType: 'user', targetId: id },
        manager,
      );
    });
  }

  /** 两个岗位与交接审计原子提交。接任人必须为在职管理员。 */
  async transferOwnership(actorId: string, id: string, password: string) {
    return this.withTeamManager(actorId, async (manager, actor) => {
      const credential = await manager.findOne(User, {
        where: { id: actorId },
        select: { passwordHash: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!(await verifyPassword(password, credential?.passwordHash)))
        throw new ForbiddenException('当前密码不正确');
      const successor = await this.managedMember(manager, id);
      const administrator = [
        successor.role,
        ...(successor.additionalRoles ?? []),
      ].find((role) => role?.code === 'administrator');
      if (successor.disabledAt || !administrator)
        throw new BadRequestException('请选择启用的管理员接任');
      await manager.update(User, actorId, { roleId: administrator.id });
      await manager.save(User, {
        ...successor,
        role: actor.role!,
        roleId: actor.role!.id,
        additionalRoles: [],
      });
      await this.auditService.record(
        {
          action: 'ownership.transfer',
          actorId,
          targetType: 'user',
          targetId: id,
        },
        manager,
      );
    });
  }

  /** 成员变更与交接共用所有者角色行锁，锁内重新确认经办人的现行身份。 */
  private withTeamManager<T>(
    actorId: string,
    work: (manager: EntityManager, actor: User) => Promise<T>,
  ) {
    return this.usersRepository.manager.transaction(async (manager) => {
      await manager.findOneOrFail(Role, {
        where: { code: 'owner' },
        lock: { mode: 'pessimistic_write' },
      });
      const actor = await manager.findOne(User, {
        where: { id: actorId },
        relations: { role: true, additionalRoles: true },
      });
      if (
        actor?.disabledAt ||
        !actor?.role?.system ||
        actor.role.code !== 'owner'
      )
        throw new ForbiddenException('需要团队管理权限');
      return work(manager, actor);
    });
  }

  private assertManageable(role: Role | null | undefined) {
    if (role?.code === 'owner')
      throw new ForbiddenException('所有者仅可通过所有权转移变更');
  }

  /** 合伙人单独授权，所有者身份不可作为兼任岗位。 */
  private async additionalRoles(
    manager: EntityManager,
    primary: Role,
    ids: string[],
  ) {
    const roles = await Promise.all(
      ids.map((id) => this.assignableRole(manager, id)),
    );
    if (
      ids.includes(primary.id) ||
      (roles.length &&
        [primary, ...roles].some((role) => role.code === 'partner'))
    )
      throw new BadRequestException('合伙人须单独授权，岗位不能重复');
    return roles;
  }

  private async assignableRole(manager: EntityManager, roleId: string) {
    const role = await manager.findOneBy(Role, { id: roleId });
    if (!role) throw new NotFoundException('角色不存在');
    this.assertManageable(role);
    return role;
  }

  private async managedMember(manager: EntityManager, id: string) {
    const user = await manager.findOne(User, {
      where: { id },
      lock: { mode: 'pessimistic_write', tables: ['users'] },
      relations: { role: true, additionalRoles: true },
    });
    if (!user) throw new NotFoundException('用户不存在');
    this.assertManageable(user.role);
    return user;
  }
}
