import { businessContext } from '../../shared/database/business-context';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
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
        username: true,
        phone: true,
        disabledAt: true,
        passwordChangedAt: true,
        sessionVersion: true,
        createdAt: true,
        updatedAt: true,
      },
      where: { id },
    });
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

  /** 仅改密流程显式加载密码散列。 */
  findByIdForAuth(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect(['user.passwordHash', 'user.sessionVersion'])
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
    const result = await this.usersRepository.manager.transaction(
      async (manager) => {
        const updated = await manager.update(User, criteria, changes);
        if (updated.affected)
          await manager.query('DELETE FROM account_tokens WHERE "userId"=$1', [
            id,
          ]);
        return updated;
      },
    );
    if (!result.affected)
      throw new UnauthorizedException('账号状态已变化，请重新登录');
  }
}
