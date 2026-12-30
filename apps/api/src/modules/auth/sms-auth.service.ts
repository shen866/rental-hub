import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import type {
  AccessCodeDto,
  BindPhoneDto,
  PhoneCodeDto,
  RecoveryDto,
} from './dto/sms.dto';
import { verifyPassword, hashPassword } from '../../common/utils/password.util';
import { AuditService } from '../audit';
import { UsersService } from '../identity';
import type { User } from '../identity/entities/user.entity';
import type { SmsRegistrationDto, SmsPasswordDto } from './dto/sms.dto';

import { AuthService } from './auth.service';
import { SmsGatewayService, validMinutes } from '../sms';
const RESEND_SECONDS = 60;
const MAX_ATTEMPTS = 5;

@Injectable()
export class SmsAuthService {
  constructor(
    private readonly auth: AuthService,
    private readonly gateway: SmsGatewayService,
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  async sendRegistrationCode(phone: string) {
    if (await this.users.accountExists(phone))
      return this.gateway.requireEnabled();
    await this.send(phone, 'register');
  }

  /** 验证、开户与审计一起提交。校验失败时仍提交错误次数。 */
  async register(dto: SmsRegistrationDto) {
    const registered = await this.db.transaction(async (manager) => {
      if (!(await this.consume(manager, dto.phone, 'register', dto.code)))
        return false;
      const hash = await hashPassword(dto.password, this.config);
      const id = await this.users.registerPhone(
        manager,
        dto.phone,
        dto.username,
        hash,
      );
      await this.audit.record(
        {
          action: 'auth.register',
          actorId: id,
          targetType: 'user',
          targetId: id,
        },
        manager,
      );
      return true;
    });
    if (!registered) throw new BadRequestException('验证码错误或已失效');
  }

  async sendAccessCode(dto: AccessCodeDto) {
    const user = await this.users.findByAccountForAuth(dto.phone);
    if (!user?.smsRegistered || user.disabledAt)
      return this.gateway.requireEnabled();
    await this.send(
      dto.phone,
      dto.purpose + ':' + user.id + ':' + user.sessionVersion,
    );
  }

  login(dto: PhoneCodeDto) {
    return this.verifyAccess(dto, 'login', (manager, user) =>
      this.auth.startSession(manager, user, 'auth.sms.login'),
    );
  }

  recover(dto: RecoveryDto) {
    return this.verifyAccess(dto, 'recover', async (manager, user) => {
      await this.users.updatePassword(
        user.id,
        await hashPassword(dto.newPassword, this.config),
        user.sessionVersion,
        manager,
      );
      await this.audit.record(
        {
          action: 'auth.password.recover',
          actorId: user.id,
          targetType: 'user',
          targetId: user.id,
        },
        manager,
      );
      return true;
    });
  }

  /** 验证失败时提交错误次数，成功时核销与对应操作一起提交。 */
  private async verifyAccess<T>(
    dto: PhoneCodeDto,
    purpose: 'login' | 'recover',
    complete: (manager: EntityManager, user: User) => Promise<T>,
  ) {
    const user = await this.users.findByAccountForAuth(dto.phone);
    if (!user?.smsRegistered || user.disabledAt)
      throw new BadRequestException('验证码错误或已失效');
    const result = await this.db.transaction(async (manager) => {
      const key = purpose + ':' + user.id + ':' + user.sessionVersion;
      if (!(await this.consume(manager, dto.phone, key, dto.code))) return null;
      return complete(manager, user);
    });
    if (result === null) throw new BadRequestException('验证码错误或已失效');
    return result;
  }

  sendOldCode(user: User) {
    if (!user.smsRegistered) throw new ForbiddenException('尚未绑定手机号');
    return this.send(
      user.account,
      'old:' + user.id + ':' + user.sessionVersion,
    );
  }

  async sendNewCode(user: User, phone: string) {
    if (user.smsRegistered && phone === user.account)
      throw new BadRequestException('请使用新手机号');
    if (phone !== user.account && (await this.users.accountExists(phone)))
      throw new BadRequestException('手机号已被使用，请联系管理员核对');
    await this.send(phone, 'new:' + user.id + ':' + user.sessionVersion);
  }

  /** 旧号不可用时本人仍须验证当前密码及新号，审核人无法指定收件号码。 */
  async appeal(user: User, dto: BindPhoneDto) {
    const current = await this.users.findByIdForAuth(user.id);
    if (
      !current?.smsRegistered ||
      !(await verifyPassword(dto.password, current.passwordHash))
    )
      throw new BadRequestException('请核对当前账号和密码');
    const valid = await this.db.transaction(async (manager) => {
      if (
        !(await this.consume(
          manager,
          dto.phone,
          'new:' + user.id + ':' + user.sessionVersion,
          dto.code,
        ))
      )
        return false;
      const id = await this.users.requestPhoneReview(manager, user, dto.phone);
      await this.audit.record(
        {
          scope: 'platform',
          action: 'phone.appeal',
          actorId: user.id,
          targetId: id,
        },
        manager,
      );
      return true;
    });
    if (!valid) throw new BadRequestException('验证码错误或已失效');
  }

  /** 首次绑定校验密码及新号码，换号额外校验旧号码。错误时提交尝试次数。 */
  async bind(user: User, dto: BindPhoneDto) {
    const current = await this.users.findByIdForAuth(user.id);
    if (!current || !(await verifyPassword(dto.password, current.passwordHash)))
      throw new BadRequestException('当前密码不正确');
    const valid = await this.db.transaction(async (manager) => {
      const suffix = user.id + ':' + user.sessionVersion;
      if (
        user.smsRegistered &&
        (!dto.oldCode ||
          !(await this.consume(
            manager,
            user.account,
            'old:' + suffix,
            dto.oldCode,
            true,
          )))
      )
        return false;
      if (!(await this.consume(manager, dto.phone, 'new:' + suffix, dto.code)))
        return false;
      if (user.smsRegistered) {
        await manager.query(
          'UPDATE sms_challenges SET digest=NULL WHERE recipient=$1 AND purpose=$2',
          [this.digest(user.account), 'old:' + suffix],
        );
      }
      await this.users.bindPhone(manager, user, dto.phone);
      await this.audit.record(
        {
          action: 'auth.phone.bind',
          actorId: user.id,
          targetType: 'user',
          targetId: user.id,
        },
        manager,
      );
      return true;
    });
    if (!valid)
      throw new BadRequestException('验证码错误或已失效，请重新获取验证码');
  }

  sendPasswordCode(user: User) {
    return this.send(user.account, this.passwordPurpose(user));
  }

  /** 同一事务消费验证码、更新密码并撤销旧会话。 */
  async changePassword(user: User, dto: SmsPasswordDto) {
    const purpose = this.passwordPurpose(user);
    const changed = await this.db.transaction(async (manager) => {
      if (!(await this.consume(manager, user.account, purpose, dto.code)))
        return false;
      const hash = await hashPassword(dto.newPassword, this.config);
      await this.users.updatePassword(
        user.id,
        hash,
        user.sessionVersion,
        manager,
      );
      await this.audit.record(
        {
          action: 'auth.password.change',
          actorId: user.id,
          targetType: 'user',
          targetId: user.id,
        },
        manager,
      );
      return true;
    });
    if (!changed) throw new BadRequestException('验证码错误或已失效');
  }

  private passwordPurpose(user: User) {
    if (!user.smsRegistered) throw new ForbiddenException('请使用当前密码修改');
    return `password:${user.id}:${user.sessionVersion}`;
  }

  private digest(...parts: string[]) {
    return createHmac('sha256', this.config.getOrThrow<string>('app.jwtSecret'))
      .update(JSON.stringify(['sms', ...parts]))
      .digest('hex');
  }

  /** 先在数据库占用冷却窗口，发送期间不持有事务，仅成功后启用验证码。 */
  private async send(phone: string, purpose: string) {
    await this.gateway.requireEnabled();
    const recipient = this.digest(phone);
    await this.db.query(
      'DELETE FROM sms_challenges WHERE "expiresAt" <= now()',
    );
    const [reservation] = await this.db.query<{ stamp: string }[]>(
      `INSERT INTO sms_challenges(recipient,purpose,"expiresAt")
       VALUES ($1,$2,now()+$3*interval '1 minute')
       ON CONFLICT (recipient) DO UPDATE SET purpose=$2, digest=NULL, attempts=0,
       "sentAt"=now(),"expiresAt"=excluded."expiresAt"
       WHERE sms_challenges."sentAt" <= now()-$4*interval '1 second'
       RETURNING "sentAt"::text AS stamp`,
      [recipient, purpose, validMinutes, RESEND_SECONDS],
    );
    if (!reservation)
      throw new HttpException(
        '请稍后再获取验证码',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const code = randomInt(1_000_000).toString().padStart(6, '0');
    await this.gateway.send(phone, code);
    await this.db.query(
      `UPDATE sms_challenges SET digest=$1 WHERE recipient=$2 AND "sentAt"=$3`,
      [this.digest(phone, purpose, code), recipient, reservation.stamp],
    );
  }

  /** 换绑时先锁定旧码，待新码也正确后在同一事务清除旧码。错误尝试仍计次。 */
  private async consume(
    manager: EntityManager,
    phone: string,
    purpose: string,
    code: string,
    deferConsumption = false,
  ) {
    await this.gateway.requireEnabled(manager);
    const [row] = await manager.query<{ valid: boolean }[]>(
      `WITH checked AS (
        UPDATE sms_challenges SET attempts=attempts+1,
        digest=CASE WHEN digest=$3 AND NOT $5 THEN NULL ELSE digest END
        WHERE recipient=$1 AND purpose=$2 AND digest IS NOT NULL
          AND attempts<$4 AND "expiresAt">clock_timestamp()
        RETURNING (digest IS NULL OR digest=$3) AS valid
      ) SELECT valid FROM checked`,
      [
        this.digest(phone),
        purpose,
        this.digest(phone, purpose, code),
        MAX_ATTEMPTS,
        deferConsumption,
      ],
    );
    return row?.valid ?? false;
  }
}
