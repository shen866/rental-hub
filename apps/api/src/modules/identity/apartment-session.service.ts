import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import type { BusinessContext } from '../../shared/database/business-context';
import { bindApartment } from '../../shared/database/apartment-context';
import { JwtService } from '@nestjs/jwt';
import { DataSource, EntityManager } from 'typeorm';
import type { JwtPayload } from '../../common/guards/jwt-auth.guard';
import type { User } from './entities/user.entity';
import type {
  ApartmentChoiceDto,
  ApartmentSettingsDto,
} from './dto/access.dto';
import { AuditService } from '../audit';
import {
  employeePermissionCatalog,
  PERMISSIONS,
  hasPermission,
} from './permissions.constants';

export type ApartmentActor = User & {
  claims: JwtPayload & { membershipId: string; apartmentId: string };
};
type Selection = Omit<ApartmentChoiceDto, 'rooms'> & {
  accessVersion: number;
  memberVersion: number;
  permissions: string[];
};
export const invalidApartment = () =>
  new UnauthorizedException({
    code: 'APARTMENT_SESSION_INVALID',
    message: '公寓会话失效，请重新选择',
  });

@Injectable()
export class ApartmentSessionService {
  constructor(
    private readonly db: DataSource,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  /** 仅投影本人有效关系，所有者权限只从公寓的唯一所有者引用派生。 */
  private selections(
    manager: EntityManager,
    userId: string,
    apartmentId?: string,
  ) {
    return manager.query<Selection[]>(
      `
 SELECT m.pinned,p.id AS "roleId",x.members,p.code AS "roleCode",p.system AS "systemRole",a.id AS "apartmentId", a.name,a.address,a."addressDetail",m.id AS "membershipId", m."sessionVersion" AS "memberVersion", x."accessVersion",
 x."ownerMembershipId"=m.id AS "isOwner", x."createdBy"=m."userId" AS "isCreator",
 CASE WHEN x."ownerMembershipId"=m.id THEN '所有者' ELSE p.name END AS role,
 CASE WHEN x."ownerMembershipId"=m.id THEN ARRAY['*'] ELSE ARRAY(
 SELECT DISTINCT p.permission FROM apartment_member_roles l JOIN apartment_roles r ON r.id=l."roleId"
 CROSS JOIN LATERAL unnest(r.permissions) AS p(permission)
 WHERE l."subjectId"=m.id AND r."retiredAt" IS NULL AND (p.permission=ANY($3::text[]) OR
 (r.system AND r.code='administrator' AND p.permission='settings:manage'))
 UNION SELECT 'user:manage' WHERE m."canManageMembers" AND EXISTS(
 SELECT FROM apartment_member_roles l JOIN apartment_roles r ON r.id=l."roleId"
 WHERE l."subjectId"=m.id AND r.system AND r.code='administrator' AND r."retiredAt" IS NULL)) END AS permissions
 FROM apartment_members m JOIN apartment_access x USING ("apartmentId")
 JOIN apartment_directory a ON a.id=m."apartmentId"
 JOIN apartment_member_roles h ON h."subjectId"=m.id AND h."isPrimary" JOIN apartment_roles p ON p.id=h."roleId"
 WHERE m."userId"=$1 AND ($2::uuid IS NULL OR a.id=$2) AND m."endedAt" IS NULL AND m."disabledAt" IS NULL
 AND NOT x.suspended AND a."deletedAt" IS NULL ORDER BY a.name,a.id`,
      [userId, apartmentId ?? null, employeePermissionCatalog],
    );
  }

  /** 仅在选择和签发会话时补充容量，避免每次权限复核扫描所有者房间。 */
  private async withCapacity(
    manager: EntityManager,
    userId: string,
    apartmentId?: string,
  ) {
    const rows = await this.selections(manager, userId, apartmentId);
    const usage = await manager.query<
      { apartmentId: string; rooms: number; roomCount: number }[]
    >(
      'SELECT "apartmentId",rooms,"roomCount" FROM apartment_usage WHERE "apartmentId"=ANY($1::uuid[])',
      [rows.map((row) => row.apartmentId)],
    );
    const byId = new Map(usage.map((row) => [row.apartmentId, row]));
    return rows.map((row) => {
      const capacity = byId.get(row.apartmentId);
      if (!capacity) throw invalidApartment();
      const manage = hasPermission(row.permissions, PERMISSIONS.ROOM_MANAGE);
      return {
        ...row,
        rooms: manage ? capacity.rooms : 0,
        actualRooms: capacity.roomCount,
        remainingRooms: manage
          ? capacity.rooms < 0
            ? -1
            : capacity.rooms - capacity.roomCount
          : undefined,
      };
    });
  }

  /** 组合摘要只返回本人可进入的公寓，未授权房源的栋数不计入房间统计。 */
  async groupChoices(manager: EntityManager, userId: string) {
    const rows = await this.withCapacity(manager, userId);
    return rows.map(({ apartmentId, name, actualRooms, permissions }) => ({
      apartmentId,
      name,
      rooms: hasPermission(permissions, PERMISSIONS.ROOM_VIEW)
        ? actualRooms
        : null,
    }));
  }

  /** 在业务事务内按栋核对所需的全部权限。 */
  async authorizedApartments(
    manager: EntityManager,
    userId: string,
    required: string[],
  ) {
    return (await this.selections(manager, userId))
      .filter((m) => required.every((p) => hasPermission(m.permissions, p)))
      .map((m) => m.apartmentId);
  }

  async choices(id: string) {
    return (await this.withCapacity(this.db.manager, id)).map(
      ({
        accessVersion: _,
        memberVersion: _v,
        permissions: _p,
        actualRooms: _n,
        ...choice
      }) => choice,
    );
  }

  /** 固定仅属于当前有效成员关系，不变更授权或会话版本。 */
  async setPin(userId: string, membershipId: string, pinned: boolean) {
    const [rows] = await this.db.query<[{ pinned: boolean }[], number]>(
      `UPDATE apartment_members m SET pinned=$3
       FROM apartment_access x JOIN apartment_directory a ON a.id=x."apartmentId"
       WHERE m."apartmentId"=a.id AND m."userId"=$1 AND m.id=$2
       AND m."endedAt" IS NULL AND m."disabledAt" IS NULL
       AND NOT x.suspended AND a."deletedAt" IS NULL
       RETURNING m.pinned`,
      [userId, membershipId, pinned],
    );
    if (!rows.length) throw new NotFoundException('公寓不可用');
    return rows[0];
  }

  /** 仅为本人有效关系创建只读统计上下文，不向浏览器签发多套业务令牌。 */
  async summaryScopes(user: User, membershipIds: string[]) {
    const requested = new Set(membershipIds);
    const scopes = await this.operatingScopes(this.db.manager, user);
    return scopes.filter((m) => requested.has(m.membershipId));
  }

  /** 在调用方快照内读取成员和授权，每次业务事务仍须锁定、复验并绑定单公寓。 */
  async operatingScopes(manager: EntityManager, user: User) {
    const members = await this.selections(manager, user.id);
    return members.map((member) => {
      const {
        apartmentId,
        membershipId,
        permissions,
        accessVersion,
        memberVersion,
      } = member;
      const actor = {
        id: user.id,
        claims: {
          sub: user.id,
          sessionVersion: user.sessionVersion,
          loginId: user.loginId,
          apartmentId,
          membershipId,
          accessVersion,
          memberVersion,
        },
      };
      const context: BusinessContext = {
        apartmentId,
        membershipId,
        actorId: user.id,
        authorizeAndBind: async (manager) => {
          const current = await this.lock(manager, actor, undefined);
          if (permissions.some((p) => !current.permissions.includes(p)))
            throw new ForbiddenException('权限已变更');
        },
      };
      return {
        apartmentId,
        membershipId,
        permissions: permissions.toSorted(),
        accessVersion,
        memberVersion,
        name: member.name,
        address: member.address,
        addressDetail: member.addressDetail,
        context,
      };
    });
  }

  /** 每次切换重新校验成员，令牌只存身份与版本，不缓存权限。 */
  async issue(user: User, apartmentId: string) {
    const selection = (
      await this.withCapacity(this.db.manager, user.id, apartmentId)
    )[0];
    if (!selection) throw new NotFoundException('公寓不可用');
    const {
      accessVersion,
      memberVersion,
      actualRooms: _actualRooms,
      ...choice
    } = selection;
    const apartmentToken = await this.jwt.signAsync({
      scope: 'apartment',
      sub: user.id,
      sessionVersion: user.sessionVersion,
      loginId: user.loginId,
      apartmentId: choice.apartmentId,
      membershipId: choice.membershipId,
      accessVersion,
      memberVersion,
    });
    return { ...choice, apartmentToken };
  }

  /** 校验当前成员及公寓版本，失效会话不能在停用恢复后复用。 */
  async resolve(manager: EntityManager, claims: JwtPayload) {
    if (!claims.apartmentId || !claims.membershipId) throw invalidApartment();
    const [member] = await this.selections(
      manager,
      claims.sub,
      claims.apartmentId,
    );
    if (
      !member ||
      member.membershipId !== claims.membershipId ||
      member.memberVersion !== claims.memberVersion ||
      member.accessVersion !== claims.accessVersion
    )
      throw invalidApartment();
    return member;
  }

  /** 管理写入与停用、交接、成员变更按同一公寓行串行，锁后重验身份和最新权限。 */
  async lock(
    manager: EntityManager,
    actor: Pick<ApartmentActor, 'id' | 'claims'>,
    permission: string | undefined,
  ) {
    const { claims } = actor;
    await manager.query(
      `SELECT 1 FROM apartment_access WHERE "apartmentId"=$1 FOR ${permission ? 'UPDATE' : 'SHARE'}`,
      [claims.apartmentId],
    );
    const accounts = await manager.query<unknown[]>(
      'SELECT 1 FROM users WHERE id=$1 AND "disabledAt" IS NULL AND "sessionVersion"=$2 AND "loginId"=$3 FOR SHARE',
      [actor.id, claims.sessionVersion, claims.loginId],
    );
    if (!accounts.length)
      throw new UnauthorizedException({
        code: 'ACCOUNT_SESSION_INVALID',
        message: '账号已失效',
      });
    const member = await this.resolve(manager, claims);
    if (permission && !hasPermission(member.permissions, permission))
      throw new ForbiddenException('权限已变更');
    await bindApartment(manager, member.apartmentId);
    return member;
  }

  /** 配置读取与 RLS 会话绑定使用同一连接。 */
  async settings(actor: ApartmentActor) {
    return this.db.transaction(async (manager) => {
      const { apartmentId: id } = await this.lock(
        manager,
        actor,
        PERMISSIONS.SETTINGS_MANAGE,
      );
      const [row] = await manager.query<ApartmentSettingsDto[]>(
        'SELECT "billingLeadDays","meterReadingReminderDays","skipWorkOrderAcceptance" FROM apartment_settings WHERE "apartmentId"=$1',
        [id],
      );
      if (!row) throw new NotFoundException('未找到经营设置');
      return row;
    });
  }

  /** 经营参数与操作记录在本公寓事务内提交。 */
  updateSettings(actor: ApartmentActor, dto: ApartmentSettingsDto) {
    return this.db.transaction(async (manager) => {
      const { apartmentId, membershipId } = await this.lock(
        manager,
        actor,
        PERMISSIONS.SETTINGS_MANAGE,
      );
      await manager.query(
        'UPDATE apartment_settings SET "billingLeadDays"=$2,"meterReadingReminderDays"=$3,"skipWorkOrderAcceptance"=$4 WHERE "apartmentId"=$1',
        [
          apartmentId,
          dto.billingLeadDays,
          dto.meterReadingReminderDays,
          dto.skipWorkOrderAcceptance,
        ],
      );
      await this.audit.record(
        {
          scope: 'apartment',
          action: 'settings.update',
          actorId: actor.id,
          apartmentId,
          membershipId,
          targetId: apartmentId,
        },
        manager,
      );
      return dto;
    });
  }
}
