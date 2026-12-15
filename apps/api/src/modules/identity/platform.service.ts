import { bindApartment } from '../../shared/database/apartment-context';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { hashPassword } from '../../common/utils/password.util';
import { AuditService } from '../audit';
import { User } from './entities/user.entity';
import {
  AccessStatusDto,
  GrantDto,
  NewAccountDto,
  PlatformApartmentDto,
  PlatformLogDto,
  PlatformUserDto,
  ProvisionApartmentDto,
  RedeemCredentialDto,
  ToggleDto,
} from './dto/access.dto';
import {
  initializeApartmentAccess,
  syncApartmentRoles,
} from './apartment-access';

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const userProjection = `SELECT u.id,u.username,u.account,u."disabledAt" IS NOT NULL AS disabled,u."activatedAt" IS NOT NULL AS activated,
 ARRAY(SELECT permission FROM platform_grants WHERE "userId"=u.id ORDER BY permission) AS grants FROM users u`;

@Injectable()
export class PlatformService {
  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async self(id: string) {
    const [user] = await this.db.query<PlatformUserDto[]>(
      userProjection + ' WHERE u.id=$1',
      [id],
    );
    return user;
  }

  /** 在新请求进入前恢复各公寓预置岗位，不改自定义岗位或新增成员。 */
  async onApplicationBootstrap() {
    if (process.env.APARTMENT_MODE !== 'true') return;
    await this.db.transaction(async (manager) => {
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtext('platform_grants'))",
      );
      const apartments = await manager.query<{ apartmentId: string }[]>(
        'SELECT "apartmentId" FROM apartment_access ORDER BY "apartmentId" FOR UPDATE',
      );
      for (const row of apartments)
        await syncApartmentRoles(manager, row.apartmentId);
    });
  }

  /** 平台管理员不自动获取建寓资格，所有授权写入按同一顺序复核。 */
  private async authorize(
    manager: EntityManager,
    actor: User,
    permission: string,
  ) {
    if (manager.queryRunner?.isTransactionActive)
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtext('platform_grants'))",
      );
    const grants = await manager.query<unknown[]>(
      `SELECT 1 FROM platform_grants g JOIN users u ON u.id=g."userId"
 WHERE u.id=$1 AND u."disabledAt" IS NULL AND u."sessionVersion"=$2 AND g.permission=ANY($3::text[])`,
      [
        actor.id,
        actor.sessionVersion,
        permission === 'create' ? [permission] : ['admin', permission],
      ],
    );
    if (!grants.length)
      throw new ForbiddenException({
        code:
          permission === 'create' ? 'CREATE_NOT_GRANTED' : 'PERMISSION_DENIED',
        message: '没有该项授权',
      });
  }

  /** 仅有建寓授权管理权限时不返回其他平台岗位。 */
  async users(actor: User) {
    const { grants } = await this.self(actor.id);
    if (
      grants.includes('grant-create') &&
      !grants.some((p) => p === 'admin' || p === 'accounts')
    ) {
      await this.authorize(this.db.manager, actor, 'grant-create');
      return this.db.query<
        PlatformUserDto[]
      >(`SELECT u.id,u.username,u.account,u."disabledAt" IS NOT NULL AS disabled,u."activatedAt" IS NOT NULL AS activated,
      ARRAY(SELECT permission FROM platform_grants WHERE "userId"=u.id AND permission='create') AS grants FROM users u ORDER BY u.account`);
    }
    await this.authorize(this.db.manager, actor, 'accounts');
    return this.db.query<PlatformUserDto[]>(
      userProjection + ' ORDER BY u.account',
    );
  }

  async apartments(actor: User) {
    await this.authorize(this.db.manager, actor, 'access');
    return this.db.query<
      PlatformApartmentDto[]
    >(`SELECT x."apartmentId",a.name,a.address,x.suspended,x."accessVersion",
 COALESCE((SELECT json_agg(json_build_object('accessVersion',b."accessVersion",'confirmed',b."confirmedAt" IS NOT NULL,'suspendedAt',b."suspendedAt",'restoredAt',b."restoredAt") ORDER BY b."accessVersion" DESC)
 FROM apartment_service_breaks b WHERE b."apartmentId"=x."apartmentId"),'[]') AS breaks
 FROM apartment_access x JOIN apartment_directory a ON a.id=x."apartmentId" ORDER BY a.name,a.id`);
  }

  async logs(actor: User) {
    await this.authorize(this.db.manager, actor, 'audit');
    return this.db.query<
      PlatformLogDto[]
    >(`SELECT action,"actorId","targetId","createdAt",COALESCE(details->>'reason','') AS reason,
 concat_ws(' · ',CASE WHEN outcome='FAILURE' THEN '失败' END,details->>'permission',CASE WHEN details?'enabled' THEN CASE WHEN (details->>'enabled')::boolean THEN '启用' ELSE '停用' END END) AS summary
 FROM operation_audits WHERE scope='platform' AND (action NOT LIKE '% /%' OR outcome='FAILURE') ORDER BY "createdAt" DESC,id LIMIT 100`);
  }

  /** 开户不设置长期密码，不覆盖已有账号。 */
  open(actor: User, dto: NewAccountDto) {
    return this.db.transaction(async (manager) => {
      await this.authorize(manager, actor, 'accounts');
      const [user] = await manager.query<{ id: string }[]>(
        `INSERT INTO users(account,username,"passwordHash","activatedAt") VALUES ($1,$2,'!',NULL)
 ON CONFLICT (account) DO NOTHING RETURNING id`,
        [dto.account, dto.username.trim()],
      );
      if (!user) throw new ConflictException('账号已存在，请核对后复用');
      return this.credential(manager, actor, user.id, 'activate', '首次开户');
    });
  }

  /** 重发替换旧摘要，运营员不能凭开户权接管平台管理员。 */
  reissue(actor: User, id: string, reason: string) {
    return this.db.transaction(async (manager) => {
      await this.authorize(manager, actor, 'accounts');
      const [target] = await manager.query<PlatformUserDto[]>(
        userProjection + ' WHERE u.id=$1 FOR UPDATE',
        [id],
      );
      if (!target || target.disabled) throw new NotFoundException('账号不可用');
      if (target.grants.some((grant) => grant !== 'create'))
        await this.authorize(manager, actor, 'admin');
      return this.credential(
        manager,
        actor,
        id,
        target.activated ? 'reset' : 'activate',
        reason,
      );
    });
  }

  /** 凭证仅在发行时返回一次，审计不含明文或摘要。 */
  private async credential(
    manager: EntityManager,
    actor: User,
    id: string,
    purpose: string,
    reason: string,
  ) {
    const token = randomBytes(32).toString('hex');
    const [issued] = await manager.query<{ expiresAt: Date }[]>(
      `INSERT INTO account_tokens ("userId",digest,purpose,"expiresAt") VALUES ($1,$2,$3,now()+interval '30 minutes')
 ON CONFLICT ("userId") DO UPDATE SET digest=excluded.digest,purpose=excluded.purpose,"expiresAt"=excluded."expiresAt" RETURNING "expiresAt"`,
      [id, digest(token), purpose],
    );
    await this.audit.record(
      {
        scope: 'platform',
        action: 'account.' + purpose,
        actorId: actor.id,
        targetId: id,
        details: { reason },
      },
      manager,
    );
    return { token, expiresAt: issued.expiresAt };
  }

  /** 核验结果仅用于本人确认。设置密码时仍须再次锁定并验证原始凭证。 */
  async credentialAccount(token: string) {
    const [user] = await this.db.query<{ account: string }[]>(
      `SELECT u.account FROM account_tokens t JOIN users u ON u.id=t."userId"
      WHERE t.digest=$1 AND t."expiresAt">clock_timestamp() AND u."disabledAt" IS NULL`,
      [digest(token)],
    );
    if (!user)
      throw new BadRequestException('凭证已失效，请联系开户人重新签发');
    return user;
  }

  /** 锁定账号后原子消费，重置密码使所有旧会话立即失效。 */
  async redeem(dto: RedeemCredentialDto) {
    const hash = await hashPassword(dto.newPassword, this.config);
    return this.db.transaction(async (manager) => {
      const [user] = await manager.query<{ id: string }[]>(
        `SELECT u.id FROM users u JOIN account_tokens t ON t."userId"=u.id
 WHERE t.digest=$1 AND t."expiresAt">now() AND u."disabledAt" IS NULL FOR UPDATE OF u`,
        [digest(dto.token)],
      );
      if (!user) throw new BadRequestException('凭证已失效');
      const consumed = await manager.query<{ id: string }[]>(
        `WITH used AS (DELETE FROM account_tokens WHERE digest=$1 AND "expiresAt">clock_timestamp() RETURNING "userId") SELECT "userId" AS id FROM used`,
        [digest(dto.token)],
      );
      if (!consumed.length) throw new BadRequestException('凭证已失效');
      await manager.query(
        `UPDATE users SET "activatedAt"=COALESCE("activatedAt",now()),"passwordHash"=$2,"passwordChangedAt"=now(),"sessionVersion"="sessionVersion"+1 WHERE id=$1`,
        [user.id, hash],
      );
      await this.audit.record(
        {
          scope: 'account',
          action: 'credential.consume',
          actorId: user.id,
          targetId: user.id,
        },
        manager,
      );
      return { success: true };
    });
  }

  /** 撤权和停用共用同一把锁，事务提交前保证至少一位有效管理员。 */
  async changeAccount(
    actor: User,
    id: string,
    dto: ToggleDto,
    permission?: GrantDto['permission'],
  ) {
    return this.db.transaction(async (manager) => {
      await this.authorize(
        manager,
        actor,
        permission === 'create'
          ? 'grant-create'
          : permission
            ? 'admin'
            : 'accounts',
      );
      const [target] = await manager.query<PlatformUserDto[]>(
        userProjection + ' WHERE u.id=$1 FOR UPDATE',
        [id],
      );
      if (!target) throw new NotFoundException('账号不存在');
      if (!permission && target.grants.some((grant) => grant !== 'create'))
        await this.authorize(manager, actor, 'admin');
      if (permission) {
        if (dto.enabled && (!target.activated || target.disabled))
          throw new ConflictException('账号尚未激活或已停用');
        if (target.grants.includes(permission) === dto.enabled)
          return { success: true };
        if (dto.enabled) {
          await manager.query(
            'INSERT INTO platform_grants ("userId",permission,"grantedBy") VALUES ($1,$2,$3)',
            [id, permission, actor.id],
          );
          if (permission !== 'create')
            await manager.query(
              'DELETE FROM account_tokens WHERE "userId"=$1',
              [id],
            );
        } else
          await manager.query(
            'DELETE FROM platform_grants WHERE "userId"=$1 AND permission=$2',
            [id, permission],
          );
      } else {
        if (target.disabled === !dto.enabled) return { success: true };
        const owned = await manager.query<unknown[]>(
          'SELECT 1 FROM apartment_access x JOIN apartment_members m ON m.id=x."ownerMembershipId" WHERE m."userId"=$1',
          [id],
        );
        if (!dto.enabled && owned.length)
          throw new ConflictException({
            code: 'OWNER_TRANSFER_REQUIRED',
            message: '请先交接所拥有的公寓',
          });
        await manager.query(
          'UPDATE users SET "disabledAt"=CASE WHEN $2 THEN NULL ELSE now() END,"sessionVersion"="sessionVersion"+1 WHERE id=$1',
          [id, dto.enabled],
        );
        if (!dto.enabled)
          await manager.query(
            `UPDATE apartment_invitations SET "closedAt"=now() WHERE "closedAt" IS NULL AND ("targetUserId"=$1 OR "inviterMembershipId" IN (SELECT id FROM apartment_members WHERE "userId"=$1))`,
            [id],
          );
        await manager.query('DELETE FROM account_tokens WHERE "userId"=$1', [
          id,
        ]);
      }
      const admins = await manager.query<unknown[]>(
        `SELECT 1 FROM platform_grants g JOIN users u ON u.id=g."userId" WHERE permission='admin' AND u."disabledAt" IS NULL AND u."activatedAt" IS NOT NULL`,
      );
      if (!admins.length)
        throw new ConflictException({
          code: 'LAST_PLATFORM_ADMIN',
          message: '请保留最后一名有效平台管理员',
        });
      await this.audit.record(
        {
          scope: 'platform',
          action: permission ? 'platform.grant' : 'account.status',
          actorId: actor.id,
          targetId: id,
          details: { permission, enabled: dto.enabled, reason: dto.reason },
        },
        manager,
      );
      return { success: true };
    });
  }

  /** 版本冲突时禁止覆盖其他运营员的决定，停复用均更新公寓版本。 */
  access(actor: User, id: string, dto: AccessStatusDto) {
    return this.db.transaction(async (manager) => {
      await this.authorize(manager, actor, 'access');
      const [row] = await manager.query<PlatformApartmentDto[]>(
        'SELECT suspended,"accessVersion" FROM apartment_access WHERE "apartmentId"=$1 FOR UPDATE',
        [id],
      );
      if (!row) throw new NotFoundException('公寓不存在');
      if (row.accessVersion !== dto.expectedVersion)
        throw new ConflictException({
          code: 'STALE_VERSION',
          message: '状态已变更，请刷新',
        });
      if (row.suspended === dto.enabled) {
        if (dto.enabled)
          await manager.query(
            `INSERT INTO apartment_service_breaks
          SELECT "apartmentId","accessVersion","suspendedAt",clock_timestamp() FROM apartment_access WHERE "apartmentId"=$1 AND "suspendedAt" IS NOT NULL`,
            [id],
          );
        await manager.query(
          'UPDATE apartment_access SET suspended=$2,"suspendedAt"=CASE WHEN $2 THEN clock_timestamp() ELSE NULL END,"accessVersion"="accessVersion"+1 WHERE "apartmentId"=$1',
          [id, !dto.enabled],
        );
        await this.audit.record(
          {
            scope: 'platform',
            action: 'apartment.access',
            actorId: actor.id,
            targetId: id,
            details: { enabled: dto.enabled, reason: dto.reason },
          },
          manager,
        );
      }
      return { success: true };
    });
  }

  /** 确认指定停用区间，仅允许调度器补齐未完成业务日。 */
  confirmBreak(actor: User, id: string, version: number, reason: string) {
    return this.db.transaction(async (manager) => {
      await this.authorize(manager, actor, 'access');
      const [active] = await manager.query<unknown[]>(
        'SELECT 1 FROM apartment_access WHERE "apartmentId"=$1 AND NOT suspended FOR UPDATE',
        [id],
      );
      if (!active) throw new ConflictException('请先恢复公寓');
      const [period] = await manager.query<unknown[]>(
        'SELECT 1 FROM apartment_service_breaks WHERE "apartmentId"=$1 AND "accessVersion"=$2 AND "confirmedAt" IS NULL',
        [id, version],
      );
      if (!period) throw new ConflictException('停用记录不存在或已经确认');
      await manager.query(
        'UPDATE apartment_service_breaks SET "confirmedAt"=now() WHERE "apartmentId"=$1 AND "accessVersion"=$2',
        [id, version],
      );
      await this.audit.record(
        {
          scope: 'platform',
          actorId: actor.id,
          targetId: id,
          action: 'apartment.catchup',
          details: { version, reason },
        },
        manager,
      );
      return { success: true };
    });
  }

  /** 建档、所有者、岗位、默认配置与审计共同提交，同一账号重试时核对原输入。 */
  provision(actor: User, dto: ProvisionApartmentDto) {
    return this.db.transaction(async (manager) => {
      await this.authorize(manager, actor, 'create');
      const name = dto.name.trim(),
        address = dto.address.trim();
      const { defaultWaterUnitPrice: water, defaultPowerUnitPrice: power } =
        dto;
      const key = digest(
        JSON.stringify(
          water == null && power == null
            ? [name, address]
            : [name, address, water, power],
        ),
      );
      const [prior] = await manager.query<
        { apartmentId: string; requestDigest: string }[]
      >(
        'SELECT "apartmentId","requestDigest" FROM apartment_access WHERE "createdBy"=$1 AND "requestId"=$2',
        [actor.id, dto.requestId],
      );
      if (prior) {
        if (prior.requestDigest !== key)
          throw new ConflictException('请求编号已用于其他公寓');
        return { apartmentId: prior.apartmentId };
      }
      const apartmentId = randomUUID();
      await bindApartment(manager, apartmentId);
      await manager.query(
        'INSERT INTO apartments(id,name,address,"defaultWaterUnitPrice","defaultPowerUnitPrice") VALUES ($1,$2,$3,$4,$5)',
        [apartmentId, name, address, water, power],
      );
      const membershipId = await initializeApartmentAccess(
        manager,
        apartmentId,
        actor.id,
        dto.requestId,
        key,
      );
      await this.audit.record(
        {
          scope: 'apartment',
          action: 'apartment.create',
          apartmentId,
          membershipId,
          actorId: actor.id,
          targetId: apartmentId,
        },
        manager,
      );
      return { apartmentId };
    });
  }
}
