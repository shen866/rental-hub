import { OutboxDispatcher } from '../events';
import type { BillingFailureDto } from './dto/operations.dto';
import { readOperations } from './operations';
import { addressParts } from '../../shared/apartment-address';
import { bindApartment } from '../../shared/database/apartment-context';
import { createHash, randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { reserveOwnership } from './quota';
import { DataSource, EntityManager } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { hashPassword, verifyPassword } from '../../common/utils/password.util';
import { AuditService } from '../audit';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';
import {
  CreatePlatformUserDto,
  AccessStatusDto,
  catalog,
  requires,
  SaveQuotaDto,
  QuotaDto,
  SaveSystemRoleDto,
  SystemRoleDto,
  AssignSystemRolesDto,
  HandoverDto,
  SystemOverviewDto,
  PlatformApartmentDto,
  PlatformLogDto,
  PlatformUserDto,
  PhoneAppealDto,
  ProvisionApartmentDto,
  ToggleDto,
} from './dto/access.dto';
import {
  initializeApartmentAccess,
  syncApartmentRoles,
} from './apartment-access';

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const userProjection = `SELECT u.id,u.username,u.account,u."smsRegistered",u."disabledAt" IS NOT NULL AS disabled,u."activatedAt" IS NOT NULL AS activated,
 q.apartments,q.members,q.rooms,q.owned,q."ownedRooms",
 json_build_object('apartments',coalesce(o.apartments,-2),'members',coalesce(o.members,-2),'rooms',coalesce(o.rooms,-2)) overrides,
 (SELECT count(*)::int FROM apartment_members m JOIN apartment_access x USING ("apartmentId") WHERE m."userId"=u.id AND m."endedAt" IS NULL AND m.id<>x."ownerMembershipId") joined,
 ARRAY(SELECT "roleId" FROM platform_user_roles WHERE "userId"=u.id ORDER BY "roleId") AS "roleIds",
 ARRAY(SELECT name FROM platform_user_roles JOIN platform_roles ON id="roleId" WHERE "userId"=u.id ORDER BY "roleId") AS "roleNames",
 ARRAY(SELECT permission FROM platform_permissions WHERE "userId"=u.id ORDER BY permission) AS grants FROM users u JOIN effective_quotas q ON q.id=u.id LEFT JOIN user_quotas o ON o."userId"=u.id`;

@Injectable()
export class PlatformService {
  constructor(
    private readonly config: ConfigService,
    private readonly db: DataSource,
    private readonly accounts: UsersService,
    private readonly audit: AuditService,
    private readonly dispatcher: OutboxDispatcher,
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
    await this.db.transaction(async (manager) => {
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtext('system_management'))",
      );
      const apartments = await manager.query<{ apartmentId: string }[]>(
        'SELECT "apartmentId" FROM apartment_access ORDER BY "apartmentId" FOR UPDATE',
      );
      for (const row of apartments)
        await syncApartmentRoles(manager, row.apartmentId);
    });
  }

  /** 授权和角色变更串行，管理员身份不属于可分配权限。 */
  private async authorize(
    manager: EntityManager,
    actor: User,
    permission: string,
  ) {
    if (manager.queryRunner?.isTransactionActive)
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtext('system_management'))",
      );
    const rows = await manager.query<{ permission: string }[]>(
      `SELECT permission FROM platform_permissions g JOIN users u ON u.id=g."userId"
 WHERE u.id=$1 AND u."disabledAt" IS NULL AND u."sessionVersion"=$2 AND u."loginId"=$3`,
      [actor.id, actor.sessionVersion, actor.loginId],
    );
    const grants = rows.map((r) => r.permission);
    if (!grants.includes('admin') && !grants.includes(permission))
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: '没有该项授权',
      });
    return grants;
  }

  async failedEvents(actor: User) {
    await this.authorize(this.db.manager, actor, 'admin');
    return this.dispatcher.failedEvents();
  }

  async replayEvent(actor: User, apartmentId: string, id: string) {
    await this.dispatcher.replayFailed(id, async (manager) => {
      await this.authorize(manager, actor, 'admin');
      const [access] = await manager.query<{ suspended: boolean }[]>(
        'SELECT suspended FROM apartment_access WHERE "apartmentId"=$1 FOR SHARE',
        [apartmentId],
      );
      if (!access) throw new NotFoundException('公寓不存在');
      if (access.suspended)
        throw new ConflictException('公寓已停用，恢复服务后才能重放');
      await bindApartment(manager, apartmentId);
      await this.record(manager, actor, 'outbox.replay', id, undefined, {
        apartmentId,
      });
    });
    return { success: true };
  }

  async users(actor: User) {
    await this.authorize(this.db.manager, actor, 'accounts');
    return this.db.query<PlatformUserDto[]>(
      userProjection + ' ORDER BY u.account',
    );
  }

  async appeals(actor: User) {
    await this.authorize(this.db.manager, actor, 'admin');
    return this.db.query<PhoneAppealDto[]>(
      'SELECT a.id,a."userId",a.phone,a."expiresAt" FROM phone_appeals a JOIN users u ON u.id=a."userId" WHERE a.version=u."sessionVersion" AND u."disabledAt" IS NULL AND a."expiresAt">now() ORDER BY a."expiresAt"',
    );
  }

  /** 只允许系统管理员对指定版本的申请作决定，旧申请重放不得误批新号码。 */
  reviewAppeal(actor: User, id: string, dto: ToggleDto) {
    return this.db.transaction(async (manager) => {
      const grants = await this.authorize(manager, actor, 'admin');
      const [row] = await manager.query<
        (PhoneAppealDto & { version: number })[]
      >(
        'SELECT * FROM phone_appeals WHERE id=$1 AND "expiresAt">now() FOR UPDATE',
        [id],
      );
      if (!row) throw new ConflictException('申请已失效，请刷新');
      await this.target(manager, actor, row.userId, grants);
      if (dto.enabled)
        await this.accounts.bindPhone(
          manager,
          { id: row.userId, sessionVersion: row.version },
          row.phone,
        );
      await manager.query('DELETE FROM phone_appeals WHERE id=$1', [id]);
      return this.record(
        manager,
        actor,
        'phone.review',
        row.userId,
        dto.reason,
        { enabled: dto.enabled, requestId: id },
      );
    });
  }

  async billingFailures(actor: User) {
    await this.authorize(this.db.manager, actor, 'admin');
    return this.db.query<BillingFailureDto[]>(`
      SELECT f.id,a.name AS "apartmentName",f.side,f."throughDate",f."createdAt",f.diagnosis
      FROM platform_billing_failures f JOIN apartment_directory a ON a.id=f."apartmentId"
      ORDER BY f."createdAt" DESC,f.id LIMIT 100`);
  }

  async operations(actor: User) {
    await this.authorize(this.db.manager, actor, 'admin');
    return readOperations(this.config.get<string>('RUNTIME_IMAGE') ?? '');
  }

  /** 概览只返回汇总，不授予用户或公寓明细读取权。 */
  async overview(actor: User) {
    await this.authorize(this.db.manager, actor, 'overview');
    const [result] = await this.db.query<SystemOverviewDto[]>(`SELECT
 (SELECT count(*)::int FROM users) users,
 (SELECT count(*)::int FROM effective_quotas WHERE (apartments>=0 AND owned>apartments) OR (rooms>=0 AND "ownedRooms">rooms)) "exceededUsers",
 (SELECT count(*)::int FROM effective_quotas WHERE apartments>=0 AND owned>=apartments) "fullUsers",
 count(*)::int apartments,coalesce(sum("roomCount"),0)::int rooms,
 count(*) FILTER(WHERE members>=0 AND "memberCount">=members)::int "fullMembers",
 (SELECT count(*)::int FROM effective_quotas WHERE rooms>=0 AND "ownedRooms">=rooms) "fullRooms",
 count(*) FILTER(WHERE members>=0 AND "memberCount">members)::int exceeded
 FROM apartment_usage JOIN apartment_directory ON id="apartmentId"`);
    return result;
  }

  async roles(actor: User) {
    await this.authorize(this.db.manager, actor, 'roles');
    const roles = await this.db.query<SystemRoleDto[]>(
      `SELECT r.*,count(l."userId")::int assigned FROM platform_roles r LEFT JOIN platform_user_roles l ON l."roleId"=r.id GROUP BY r.id ORDER BY name`,
    );
    return { roles, catalog };
  }

  private checkDelegation(grants: string[], permissions: string[]) {
    if (
      !grants.includes('admin') &&
      permissions.some((p) => !grants.includes(p))
    )
      throw new ForbiddenException('不能变更超出本人权限范围的角色');
  }

  /** 修改已有角色时同时校验原权限及新权限，避免通过重写或自授提升权限。 */
  saveRole(actor: User, dto: SaveSystemRoleDto) {
    return this.db.transaction(async (manager) => {
      const grants = await this.authorize(
        manager,
        actor,
        dto.id ? 'roleEdit' : 'roleCreate',
      );
      this.checkDelegation(grants, dto.permissions);
      if (
        dto.name.trim() === '系统管理员' ||
        dto.permissions.some((p) =>
          requires[p]?.some((key) => !dto.permissions.includes(key)),
        )
      )
        throw new BadRequestException('名称不可用或缺少依赖权限');
      const id = dto.id ?? randomUUID();
      const [old] = await manager.query<SystemRoleDto[]>(
        'SELECT * FROM platform_roles WHERE id=$1 FOR UPDATE',
        [id],
      );
      if (dto.id && !old) throw new NotFoundException('角色不存在');
      if (old) this.checkDelegation(grants, old.permissions);
      const enabled = dto.enabled ?? old?.enabled ?? true;
      if (
        old &&
        !enabled &&
        (
          await manager.query<unknown[]>(
            'SELECT 1 FROM platform_user_roles WHERE "roleId"=$1 LIMIT 1',
            [id],
          )
        ).length
      )
        throw new ConflictException('请先取消成员分配再停用角色');
      await manager.query(
        `INSERT INTO platform_roles(id,name,description,permissions,enabled) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,permissions=excluded.permissions,enabled=excluded.enabled`,
        [id, dto.name.trim(), dto.description.trim(), dto.permissions, enabled],
      );
      return this.record(manager, actor, 'system.role.save', id, dto.reason, {
        before: old?.permissions,
        enabled,
        previousEnabled: old?.enabled,
        after: dto.permissions,
        name: dto.name,
      });
    });
  }

  /** 已分配角色必须先解除用户关联。 */
  retireRole(actor: User, id: string, reason?: string) {
    return this.db.transaction(async (manager) => {
      const grants = await this.authorize(manager, actor, 'roleDelete');
      const [old] = await manager.query<SystemRoleDto[]>(
        'SELECT * FROM platform_roles WHERE id=$1',
        [id],
      );
      if (!old) throw new NotFoundException('角色不存在');
      this.checkDelegation(grants, old.permissions);
      if (
        (
          await manager.query<unknown[]>(
            'SELECT FROM platform_user_roles WHERE "roleId"=$1',
            [id],
          )
        ).length
      )
        throw new ConflictException('请先解除角色分配');
      await manager.query('DELETE FROM platform_roles WHERE id=$1', [id]);
      return this.record(manager, actor, 'system.role.delete', id, reason, {
        name: old.name,
      });
    });
  }

  /** 用户写操作均保护系统管理员，普通授权者不能变更上级或自己。 */
  private async target(
    manager: EntityManager,
    actor: User,
    id: string,
    grants: string[],
  ) {
    const [target] = await manager.query<PlatformUserDto[]>(
      userProjection + ' WHERE u.id=$1 FOR UPDATE OF u',
      [id],
    );
    if (!target) throw new NotFoundException('用户不存在');
    if (target.grants.includes('admin') || actor.id === target.id)
      throw new ForbiddenException('不能修改自己或系统管理员');
    this.checkDelegation(grants, target.grants);
    return target;
  }

  /** 整体替换角色，用户不能直接获取权限键。 */
  assign(actor: User, id: string, dto: AssignSystemRolesDto) {
    return this.db.transaction(async (manager) => {
      const grants = await this.authorize(manager, actor, 'assign');
      const target = await this.target(manager, actor, id, grants);
      if (!target.activated || target.disabled || !target.smsRegistered)
        throw new ConflictException('请先完成手机号验证并启用账号');
      const roles = await manager.query<SystemRoleDto[]>(
        'SELECT permissions FROM platform_roles WHERE enabled AND id=ANY($1::uuid[]) FOR SHARE',
        [dto.roleIds],
      );
      if (roles.length !== dto.roleIds.length)
        throw new ConflictException('请重新选择角色');
      this.checkDelegation(
        grants,
        roles.flatMap((r) => r.permissions),
      );
      await manager.query('DELETE FROM platform_user_roles WHERE "userId"=$1', [
        id,
      ]);
      await manager.query(
        'INSERT INTO platform_user_roles SELECT $1,unnest($2::uuid[])',
        [id, dto.roleIds],
      );
      return this.record(manager, actor, 'system.role.assign', id, dto.reason, {
        before: target.roleIds,
        after: dto.roleIds,
      });
    });
  }

  /** 唯一管理员原子交接，双方重新登录。 */
  handover(actor: User, id: string, dto: HandoverDto) {
    return this.db.transaction(async (manager) => {
      const grants = await this.authorize(manager, actor, 'admin');
      const target = await this.target(manager, actor, id, grants);
      const [owner] = await manager.query<{ passwordHash: string }[]>(
        'SELECT "passwordHash" FROM users WHERE id=$1 AND "sessionVersion"=$2 AND "loginId"=$3 FOR UPDATE',
        [actor.id, actor.sessionVersion, actor.loginId],
      );
      if (!owner || !(await verifyPassword(dto.password, owner.passwordHash)))
        throw new ForbiddenException('当前密码不正确');
      if (!target.smsRegistered || target.disabled || !target.activated)
        throw new ConflictException('接收人须为已验证手机号的正常用户');
      await manager.query(
        'UPDATE system_admin SET "userId"=$1 WHERE "userId"=$2',
        [id, actor.id],
      );
      await manager.query(
        'DELETE FROM platform_user_roles WHERE "userId"=ANY($1::uuid[])',
        [[id, actor.id]],
      );
      await manager.query(
        'UPDATE users SET "sessionVersion"="sessionVersion"+1 WHERE id=ANY($1::uuid[])',
        [[id, actor.id]],
      );
      return this.record(manager, actor, 'system.handover', id, dto.reason);
    });
  }

  async defaults(actor: User) {
    await this.authorize(this.db.manager, actor, 'quota');
    const [row] = await this.db.query<QuotaDto[]>(
      'SELECT apartments,members,rooms FROM platform_defaults',
    );
    return row;
  }

  /** 允许降低额度，保留存量业务。仅成员上限在建寓时复制。 */
  quotas(actor: User, dto: SaveQuotaDto) {
    return this.db.transaction(async (manager) => {
      const { scope, id, apartments, members, rooms, reason } = dto;
      const grants = await this.authorize(
        manager,
        actor,
        scope === 'defaults' ? scope : scope + 'Quota',
      );
      if (
        members === 0 ||
        (scope !== 'user' && Math.min(apartments, members, rooms) < -1)
      )
        throw new BadRequestException('请核对额度，成员至少一人');
      if (scope === 'defaults') {
        await manager.query(
          'UPDATE platform_defaults SET apartments=$1,members=$2,rooms=$3',
          [apartments, members, rooms],
        );
      } else if (!id) throw new BadRequestException('缺少调整对象');
      else if (scope === 'user') {
        await this.target(manager, actor, id, grants);
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1,2))',
          [id.toLowerCase()],
        );
        await manager.query(
          `INSERT INTO user_quotas VALUES($1,nullif($2::int,-2),nullif($3::int,-2),nullif($4::int,-2)) ON CONFLICT ("userId") DO UPDATE SET apartments=excluded.apartments,members=excluded.members,rooms=excluded.rooms`,
          [id, apartments, members, rooms],
        );
      } else {
        const [row] = await manager.query<unknown[]>(
          'SELECT 1 FROM apartment_access WHERE "apartmentId"=$1 FOR UPDATE',
          [id],
        );
        if (!row) throw new NotFoundException('公寓不存在');
        await manager.query(
          'UPDATE apartment_access SET members=$2 WHERE "apartmentId"=$1',
          [id, members],
        );
      }
      return this.record(
        manager,
        actor,
        'quota.' + scope,
        scope === 'defaults' ? actor.id : id!,
        reason,
        scope === 'apartment' ? { members } : { apartments, members, rooms },
      );
    });
  }

  /** 同事务记录操作及变更，兼容旧客户端提供的原因。 */
  private async record(
    manager: EntityManager,
    actor: User,
    action: string,
    targetId: string,
    reason: string | undefined,
    changes: Record<string, unknown> = {},
  ) {
    await this.audit.record(
      {
        scope: 'platform',
        action,
        actorId: actor.id,
        targetId,
        details: { reason, ...changes },
      },
      manager,
    );
    return { success: true };
  }

  /** 仅管理员可创建非手机号账号，授权独立办理，审计不保存密码。 */
  async createUser(actor: User, input: CreatePlatformUserDto) {
    await this.authorize(this.db.manager, actor, 'admin');
    const hash = await hashPassword(input.password, this.config);
    return this.db.transaction(async (manager) => {
      await this.authorize(manager, actor, 'admin');
      const [created] = await manager.query<{ id: string }[]>(
        `INSERT INTO users(account,username,"passwordHash") VALUES ($1,$2,$3) ON CONFLICT(account) DO NOTHING RETURNING id`,
        [input.account, input.username.trim(), hash],
      );
      if (!created) throw new ConflictException('账号已存在');
      return this.record(
        manager,
        actor,
        'user.create',
        created.id,
        input.reason,
      );
    });
  }
  /** 仅查询公寓目录和容量统计，不暴露经营记录。 */
  async apartments(actor: User) {
    await this.authorize(this.db.manager, actor, 'access');
    return this.db.query<
      PlatformApartmentDto[]
    >(`SELECT usage.*,owner.id AS "ownerId",owner.username AS owner,a.name,a.address,a."addressDetail",x.suspended,x."accessVersion",
 COALESCE((SELECT json_agg(json_build_object('accessVersion',b."accessVersion",'confirmed',b."confirmedAt" IS NOT NULL,'suspendedAt',b."suspendedAt",'restoredAt',b."restoredAt") ORDER BY b."accessVersion" DESC)
 FROM apartment_service_breaks b WHERE b."apartmentId"=x."apartmentId"),'[]') AS breaks
 FROM apartment_access x JOIN apartment_usage usage USING ("apartmentId") JOIN apartment_members m ON m.id=x."ownerMembershipId" JOIN users owner ON owner.id=m."userId" JOIN apartment_directory a ON a.id=x."apartmentId" ORDER BY a.name,a.id`);
  }

  async logs(actor: User) {
    await this.authorize(this.db.manager, actor, 'audit');
    return this.db.query<
      PlatformLogDto[]
    >(`SELECT action,"actorId","targetId","createdAt",COALESCE(details->>'reason','') AS reason,
 concat_ws(' · ',CASE WHEN outcome='FAILURE' THEN '失败' END,details->>'name',details->>'after',CASE WHEN action='quota.apartment' AND NOT details?'rooms' THEN concat('成员 ',details->>'members') WHEN action LIKE 'quota.%' THEN concat('公寓 ',details->>'apartments',' 成员 ',details->>'members',' 房间 ',details->>'rooms') END,CASE WHEN details?'enabled' THEN CASE WHEN (details->>'enabled')::boolean THEN '启用' ELSE '停用' END END) AS summary
 FROM operation_audits WHERE scope='platform' AND (action NOT LIKE '% /%' OR outcome='FAILURE') ORDER BY "createdAt" DESC,id LIMIT 100`);
  }

  /** 管理员交接独立于普通账号状态操作。 */
  async changeAccount(actor: User, id: string, dto: ToggleDto) {
    return this.db.transaction(async (manager) => {
      const grants = await this.authorize(manager, actor, 'status');
      const target = await this.target(manager, actor, id, grants);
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
      return this.record(manager, actor, 'account.status', id, dto.reason, {
        enabled: dto.enabled,
      });
    });
  }
  /** 版本冲突时禁止覆盖其他运营员的决定，停复用均更新公寓版本。 */
  access(actor: User, id: string, dto: AccessStatusDto) {
    return this.db.transaction(async (manager) => {
      await this.authorize(manager, actor, dto.enabled ? 'restore' : 'suspend');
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
  confirmBreak(actor: User, id: string, version: number, reason?: string) {
    return this.db.transaction(async (manager) => {
      await this.authorize(manager, actor, 'restore');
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
      const [active] = await manager.query<unknown[]>(
        'SELECT 1 FROM users WHERE id=$1 AND "sessionVersion"=$2 AND "loginId"=$3 AND "disabledAt" IS NULL FOR SHARE',
        [actor.id, actor.sessionVersion, actor.loginId],
      );
      if (!active) throw new ForbiddenException('账号不可用');
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1,2))',
        [actor.id],
      );
      const name = dto.name.trim(),
        address = dto.address.trim();
      const { defaultWaterUnitPrice: water, defaultPowerUnitPrice: power } =
        dto;
      const parts = addressParts(address, dto.countyCode);
      const key = digest(
        JSON.stringify(
          dto.countyCode
            ? [name, address, water, power, dto.countyCode]
            : water == null && power == null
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
      const quota = await reserveOwnership(manager, actor.id);
      const apartmentId = randomUUID();
      await bindApartment(manager, apartmentId);
      await manager.query(
        'INSERT INTO apartments(id,name,address,"defaultWaterUnitPrice","defaultPowerUnitPrice","provinceCode","cityCode","countyCode","addressDetail") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [
          apartmentId,
          name,
          address,
          water,
          power,
          parts.provinceCode,
          parts.cityCode,
          parts.countyCode,
          parts.addressDetail,
        ],
      );
      const membershipId = await initializeApartmentAccess(
        manager,
        apartmentId,
        actor.id,
        dto.requestId,
        key,
      );
      await manager.query(
        'UPDATE apartment_access SET members=$2 WHERE "apartmentId"=$1',
        [apartmentId, quota.members],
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
