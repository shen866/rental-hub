import { businessContext } from '../../shared/database/business-context';
import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Repository } from 'typeorm';
import { User } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  /** 工单流转只允许选择未停用成员，不暴露手机号等账号信息。 */
  listActiveOptions() {
    const current = businessContext.getStore();
    if (!current) throw new UnauthorizedException('请先进入公寓');
    return this.usersRepository.manager.query<
      { id: string; username: string }[]
    >(
      `SELECT u.id,u.username FROM users u JOIN apartment_members m ON m."userId"=u.id WHERE m."apartmentId"=$1 AND m."disabledAt" IS NULL AND m."endedAt" IS NULL AND u."disabledAt" IS NULL ORDER BY u.username,u.id`,
      [current.apartmentId],
    );
  }

  findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({
      select: {
        id: true,
        account: true,
        smsRegistered: true,
        username: true,
        phone: true,
        disabledAt: true,
        passwordChangedAt: true,
        sessionVersion: true,
        loginId: true,
        createdAt: true,
        updatedAt: true,
      },
      where: { id },
    });
  }

  accountExists(account: string) {
    return this.usersRepository.existsBy({ account });
  }

  /** 仅认证流程显式加载密码散列。 */
  findByAccountForAuth(account: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect(['user.passwordHash', 'user.sessionVersion'])
      .where('user.account = :account', { account })
      .andWhere('"user"."activatedAt" IS NOT NULL')
      .getOne();
  }

  /** 同账号并发登录由行锁串行化，拒绝使用改密或停用前验证的凭据。 */
  async replaceLogin(manager: EntityManager, user: User, loginId: string) {
    const result = await manager.update(
      User,
      {
        id: user.id,
        sessionVersion: user.sessionVersion,
        disabledAt: IsNull(),
      },
      { loginId },
    );
    if (!result.affected)
      throw new UnauthorizedException('账号状态已变化，请重新登录');
  }

  /** 仅改密流程显式加载密码散列。 */
  findByIdForAuth(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect(['user.passwordHash', 'user.sessionVersion'])
      .where('user.id = :id', { id })
      .getOne();
  }

  /** 已验证号码作为登录账号。注册不授予平台权限或公寓成员资格。 */
  async registerPhone(
    manager: EntityManager,
    phone: string,
    username: string,
    passwordHash: string,
  ) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1,3))',
      [phone],
    );
    const [user] = await manager.query<{ id: string }[]>(
      `INSERT INTO users(account,phone,username,"passwordHash","smsRegistered")
       VALUES ($1,$1,$2,$3,true) ON CONFLICT (account) DO NOTHING RETURNING id`,
      [phone, username.trim(), passwordHash],
    );
    if (!user) throw new ConflictException('账号已存在，请登录或联系管理员');
    await this.claimInvitations(manager, user.id, phone);
    return user.id;
  }

  private async claimInvitations(
    manager: EntityManager,
    id: string,
    phone: string,
  ) {
    await manager.query(
      'UPDATE apartment_invitations SET "targetUserId"=$1,"targetPhone"=NULL WHERE "targetPhone"=$2 AND "closedAt" IS NULL AND "expiresAt">now()',
      [id, phone],
    );
  }

  /** 申请仅绑定本人已验证的新号码，密码、账号状态或手机号变化都会令原申请失效。 */
  async requestPhoneReview(manager: EntityManager, user: User, phone: string) {
    const [row] = await manager.query<{ id: string }[]>(
      `INSERT INTO phone_appeals("userId",phone,version)
 SELECT id,$2,"sessionVersion" FROM users WHERE id=$1 AND "sessionVersion"=$3 AND "disabledAt" IS NULL AND "smsRegistered" AND account<>$2
 AND NOT EXISTS(SELECT FROM system_admin WHERE "userId"=$1)
 ON CONFLICT ("userId") DO UPDATE SET id=gen_random_uuid(),phone=excluded.phone,version=excluded.version,"expiresAt"=excluded."expiresAt" RETURNING id`,
      [user.id, phone, user.sessionVersion],
    );
    if (!row) throw new ConflictException('当前账号无法通过普通申诉更换号码');
    return row.id;
  }

  /** 验证后的手机号成为唯一登录标识，换号不改变用户 ID。 */
  async bindPhone(
    manager: EntityManager,
    user: Pick<User, 'id' | 'sessionVersion'>,
    phone: string,
  ) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1,3))',
      [phone],
    );
    const [updated] = await manager.query<unknown[]>(
      'WITH changed AS (UPDATE users SET account=$1,phone=$1,"smsRegistered"=true,"sessionVersion"="sessionVersion"+1 WHERE id=$2 AND "sessionVersion"=$3 AND "disabledAt" IS NULL RETURNING id) SELECT id FROM changed',
      [phone, user.id, user.sessionVersion],
    );
    if (!updated) throw new ConflictException('账号状态已变化，请重新登录');
    await this.claimInvitations(manager, user.id, phone);
  }

  async updateProfile(id: string, username: string, phone?: string | null) {
    await this.usersRepository.update(id, {
      username: username.trim(),
      ...(phone !== undefined && { phone }),
    });
  }
  /** 仅在验证身份期间账号状态未变化时更新，避免并发改密覆盖先提交的新密码。 */
  async updatePassword(
    id: string,
    passwordHash: string,
    sessionVersion: number,
    transaction?: EntityManager,
  ): Promise<void> {
    const criteria = { id, sessionVersion, disabledAt: IsNull() };
    const changes = {
      passwordHash,
      passwordChangedAt: new Date(),
      sessionVersion: sessionVersion + 1,
    };
    const write = (manager: EntityManager) =>
      manager.update(User, criteria, changes);
    const result = transaction
      ? await write(transaction)
      : await this.usersRepository.manager.transaction(write);
    if (!result.affected)
      throw new UnauthorizedException('账号状态已变化，请重新登录');
  }
}
