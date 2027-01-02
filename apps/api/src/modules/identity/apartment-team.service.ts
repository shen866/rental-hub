import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { verifyPassword } from '../../common/utils/password.util';
import { AuditService } from '../audit';
import {
  ApartmentActor,
  ApartmentSessionService,
} from './apartment-session.service';
import {
  AcceptInvitationDto,
  ApartmentRoleDto,
  AssignedRolesDto,
  InvitationDto,
  InviteAccountDto,
  MemberStatusDto,
  PendingInviteDto,
  TeamMemberDto,
  RoleChangeDto,
} from './dto/access.dto';
import { CreateRoleDto } from './dto/create-role.dto';
import { RolesService } from './roles.service';
import {
  systemGrantSql,
  employeePermissionCatalog,
  PERMISSIONS,
} from './permissions.constants';
import { checkMemberLimit, reserveOwnership } from './quota';
import { User } from './entities/user.entity';

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const pending = `i."closedAt" IS NULL AND i."expiresAt">clock_timestamp()`;
const validInviter = `m."sessionVersion"=i."inviterVersion" AND m."disabledAt" IS NULL AND m."endedAt" IS NULL
 AND (x."ownerMembershipId"=m.id OR (m."canManageMembers" AND EXISTS(SELECT 1 FROM apartment_member_roles l JOIN apartment_roles r ON r.id=l."roleId"
 WHERE l."subjectId"=m.id AND r.code='administrator' AND r.system AND r."retiredAt" IS NULL)))`;
const invitationRoles = `ARRAY(SELECT r.name FROM apartment_invitation_roles l JOIN apartment_roles r ON r.id=l."roleId"
 WHERE l."subjectId"=i.id ORDER BY l."isPrimary" DESC,r.name) AS roles`;
const unavailable = () =>
  new ConflictException({
    code: 'INVITATION_UNAVAILABLE',
    message: '邀请已失效，请重新邀请',
  });

@Injectable()
export class ApartmentTeamService {
  constructor(
    private readonly db: DataSource,
    private readonly sessions: ApartmentSessionService,
    private readonly roles: RolesService,
    private readonly audit: AuditService,
  ) {}

  /** 成员列表不暴露账号凭证，所有关联都限定到当前公寓。 */
  async team(actor: ApartmentActor) {
    return this.db.transaction(async (manager) => {
      const caller = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.USER_MANAGE,
      );
      const { apartmentId } = caller;
      const members = await manager.query<TeamMemberDto[]>(
        `SELECT m.id AS "membershipId",u.username,u.account,m."disabledAt" IS NOT NULL AS disabled,
 m.id=x."ownerMembershipId" AS "isOwner", m."canManageMembers",
 (SELECT "roleId" FROM apartment_member_roles WHERE "subjectId"=m.id AND "isPrimary") AS "roleId",
 ARRAY(SELECT "roleId" FROM apartment_member_roles WHERE "subjectId"=m.id AND NOT "isPrimary") AS "additionalRoleIds",
 u."disabledAt" IS NULL AND m."disabledAt" IS NULL AND EXISTS(SELECT 1 FROM apartment_member_roles l JOIN apartment_roles r ON r.id=l."roleId"
 WHERE l."subjectId"=m.id AND r.code='administrator' AND r.system) AS "canTakeOwnership", ARRAY(SELECT r.name FROM apartment_member_roles l JOIN apartment_roles r ON r.id=l."roleId"
 WHERE l."subjectId"=m.id ORDER BY l."isPrimary" DESC,r.name) AS roles
 FROM apartment_members m JOIN users u ON u.id=m."userId" JOIN apartment_access x USING ("apartmentId")
 WHERE m."apartmentId"=$1 AND m."endedAt" IS NULL ORDER BY "isOwner" DESC,u.username,m.id`,
        [apartmentId],
      );
      const roles = await manager.query<ApartmentRoleDto[]>(
        'SELECT id,code,name,permissions,system FROM apartment_roles WHERE "apartmentId"=$1 AND "retiredAt" IS NULL ORDER BY name,id',
        [apartmentId],
      );
      const invitations = await manager.query<PendingInviteDto[]>(
        `SELECT i.id,coalesce(u.account,i."targetPhone") account,i."expiresAt",${invitationRoles}
 FROM apartment_invitations i LEFT JOIN users u ON u.id=i."targetUserId" WHERE i."apartmentId"=$1 AND ${pending} AND ($2 OR i."inviterMembershipId"=$3)`,
        [apartmentId, caller.isOwner, caller.membershipId],
      );
      const history = await manager.query<RoleChangeDto[]>(
        `SELECT a.details->>'name' AS name, a.details->'permissions' AS permissions,
      a."createdAt",u.username AS actor,a.action FROM operation_audits a JOIN users u ON u.id=a."actorId"
      WHERE a."apartmentId"=$1 AND a.scope='apartment' AND a.action IN ('role.save','role.retire')
      ORDER BY a."createdAt" DESC,a.id LIMIT 50`,
        [apartmentId],
      );
      return {
        memberLimit: caller.members,
        history: caller.isOwner ? history : [],
        members: members.map((m) => ({
          ...m,
          manageable:
            !m.isOwner &&
            (caller.isOwner ||
              (!m.canManageMembers &&
                [m.roleId, ...m.additionalRoleIds].every((id) =>
                  roles.some((r) => r.id === id && this.assignable(r, caller)),
                ))),
        })),
        roles: roles.map((r) => ({
          ...r,
          assignable: this.assignable(r, caller),
        })),
        invitations,
        catalog: this.roles.permissionCatalog(),
      };
    });
  }

  /** 仅向受邀人返回本寓有效岗位的权限，采用成员会话的授权范围。 */
  inbox(id: string) {
    return this.db.query<InvitationDto[]>(
      `SELECT i.id,a.name,a.address,a."addressDetail",i."expiresAt",u.username AS inviter,${invitationRoles},
 ARRAY(SELECT DISTINCT p.permission FROM apartment_invitation_roles l
 JOIN apartment_roles r ON r.id=l."roleId" AND r."apartmentId"=i."apartmentId"
 CROSS JOIN LATERAL unnest(r.permissions) AS p(permission)
 WHERE l."subjectId"=i.id AND r."retiredAt" IS NULL AND (p.permission=ANY($2::text[])
 OR ${systemGrantSql})
 ORDER BY p.permission) AS permissions
 FROM apartment_invitations i JOIN apartment_access x USING ("apartmentId") JOIN apartment_directory a ON a.id=i."apartmentId"
 JOIN apartment_members m ON m.id=i."inviterMembershipId" JOIN users u ON u.id=m."userId"
 WHERE i."targetUserId"=$1 AND ${pending} AND NOT x.suspended AND ${validInviter} AND u."disabledAt" IS NULL`,
      [id, employeePermissionCatalog],
    );
  }

  private assignable(
    role: ApartmentRoleDto,
    caller: { isOwner: boolean; permissions: string[] },
  ) {
    return (
      caller.isOwner ||
      (role.code !== 'administrator' &&
        role.permissions.every((p) => caller.permissions.includes(p)))
    );
  }

  /** 主辅岗位必须同属本寓，合伙人保持单独授权。 */
  private async assigned(
    manager: EntityManager,
    apartmentId: string,
    dto: AssignedRolesDto,
    caller: { isOwner: boolean; permissions: string[] },
  ) {
    const ids = [dto.roleId, ...(dto.additionalRoleIds ?? [])];
    const rows = await manager.query<ApartmentRoleDto[]>(
      'SELECT code,permissions FROM apartment_roles WHERE "apartmentId"=$1 AND "retiredAt" IS NULL AND id=ANY($2::uuid[])',
      [apartmentId, ids],
    );
    if (
      rows.length !== ids.length ||
      (ids.length > 1 &&
        rows.some((r) => r.code === 'partner' || r.code.startsWith('partner_')))
    )
      throw new BadRequestException('岗位不可用、重复或合伙人兼任');
    if (rows.some((role) => !this.assignable(role, caller)))
      throw new ForbiddenException('不得授予超出本人范围的岗位');
    return ids;
  }

  /** 每次发给同一账号的新邀请会取代旧邀请。 */
  invite(actor: ApartmentActor, dto: InviteAccountDto) {
    return this.db.transaction(async (manager) => {
      const caller = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.USER_MANAGE,
      );
      const { apartmentId, membershipId } = caller;
      const ids = await this.assigned(manager, apartmentId, dto, caller);
      await checkMemberLimit(manager, apartmentId);
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1,3))',
        [dto.phone],
      );
      const [user] = await manager.query<{ id: string; available: boolean }[]>(
        'SELECT id,"smsRegistered" AND "disabledAt" IS NULL AND "activatedAt" IS NOT NULL available FROM users WHERE account=$1',
        [dto.phone],
      );
      if (user && !user.available)
        throw new ConflictException('对方手机号尚未验证或账号不可用');
      if (user) await this.ensureAbsent(manager, apartmentId, user.id);
      const token = randomBytes(32).toString('hex');
      await manager.query(
        'UPDATE apartment_invitations SET "closedAt"=now() WHERE "apartmentId"=$1 AND ("targetUserId"=$2 OR "targetPhone"=$5) AND "closedAt" IS NULL AND ($3 OR "inviterMembershipId"=$4)',
        [apartmentId, user?.id, caller.isOwner, membershipId, dto.phone],
      );
      const [row] = await manager.query<{ id: string; expiresAt: Date }[]>(
        `INSERT INTO apartment_invitations ("apartmentId","inviterMembershipId","targetUserId",digest,"inviterVersion","targetPhone") VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,"expiresAt"`,
        [
          apartmentId,
          membershipId,
          user?.id,
          digest(token),
          actor.claims.memberVersion,
          user ? null : dto.phone,
        ],
      );
      await manager.query(
        'INSERT INTO apartment_invitation_roles SELECT $1,$2,id,n=1 FROM unnest($3::uuid[]) WITH ORDINALITY t(id,n)',
        [apartmentId, row.id, ids],
      );
      await this.record(manager, actor, 'invitation.create', row.id);
      return { token, expiresAt: row.expiresAt };
    });
  }

  private async ensureAbsent(
    manager: EntityManager,
    apartmentId: string,
    userId: string,
  ) {
    const prior = await manager.query<unknown[]>(
      'SELECT 1 FROM apartment_members WHERE "apartmentId"=$1 AND "userId"=$2 AND "endedAt" IS NULL',
      [apartmentId, userId],
    );
    if (prior.length) throw new ConflictException('账号已有成员关系');
  }

  /** 与接受邀请共用公寓锁，不能重复消费。 */
  revoke(actor: ApartmentActor, id: string) {
    return this.db.transaction(async (manager) => {
      const { apartmentId, isOwner, membershipId } = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.USER_MANAGE,
      );
      const rows = await manager.query<unknown[]>(
        `SELECT 1 FROM apartment_invitations i WHERE id=$1 AND "apartmentId"=$2 AND ${pending} AND ($3 OR "inviterMembershipId"=$4)`,
        [id, apartmentId, isOwner, membershipId],
      );
      if (!rows.length) throw unavailable();
      await manager.query(
        'UPDATE apartment_invitations SET "closedAt"=now() WHERE id=$1',
        [id],
      );
      return this.record(manager, actor, 'invitation.revoke', id);
    });
  }

  /** 与撤销、停用及交接同序锁定公寓，锁后复核邀请、目标、邀请人和角色。 */
  accept(actor: User, dto: AcceptInvitationDto) {
    return this.db.transaction(async (manager) => {
      const params = [dto.invitationId, actor.id, digest(dto.token)];
      const [access] = await manager.query<{ apartmentId: string }[]>(
        `SELECT x."apartmentId" FROM apartment_access x JOIN apartment_invitations i USING ("apartmentId")
 WHERE i.id=$1 AND i."targetUserId"=$2 AND i.digest=$3 AND NOT x.suspended FOR UPDATE OF x`,
        params,
      );
      if (!access) throw unavailable();
      const { apartmentId } = access;
      const [valid] = await manager.query<unknown[]>(
        `SELECT 1 FROM apartment_invitations i JOIN apartment_access x USING ("apartmentId")
 JOIN apartment_members m ON m.id=i."inviterMembershipId" JOIN users u ON u.id=m."userId" JOIN users t ON t.id=i."targetUserId"
 WHERE i.id=$1 AND i."targetUserId"=$2 AND i.digest=$3 AND ${pending} AND ${validInviter}
 AND NOT x.suspended AND u."disabledAt" IS NULL AND m."endedAt" IS NULL AND m."disabledAt" IS NULL
 AND t."disabledAt" IS NULL AND t."sessionVersion"=$4 AND t."loginId"=$5 AND EXISTS (SELECT 1 FROM apartment_invitation_roles WHERE "subjectId"=i.id AND "isPrimary") FOR SHARE OF t,u`,
        [...params, actor.sessionVersion, actor.loginId],
      );
      if (!valid) throw unavailable();
      const assigned = await manager.query<ApartmentRoleDto[]>(
        `SELECT r.code,r.permissions FROM apartment_invitation_roles l JOIN apartment_roles r ON r.id=l."roleId"
        WHERE l."subjectId"=$1 AND r."retiredAt" IS NULL`,
        [dto.invitationId],
      );
      const [inviter] = await manager.query<
        { isOwner: boolean; permissions: string[] }[]
      >(
        `SELECT m.id=x."ownerMembershipId" AS "isOwner",
        ARRAY(SELECT DISTINCT unnest(r.permissions) FROM apartment_member_roles l JOIN apartment_roles r ON r.id=l."roleId" WHERE l."subjectId"=m.id AND r."retiredAt" IS NULL) permissions
        FROM apartment_invitations i JOIN apartment_members m ON m.id=i."inviterMembershipId" JOIN apartment_access x ON x."apartmentId"=m."apartmentId" WHERE i.id=$1`,
        [dto.invitationId],
      );
      if (
        !assigned.length ||
        assigned.some((r) => !this.assignable(r, inviter))
      )
        throw unavailable();
      await checkMemberLimit(manager, apartmentId);
      await this.ensureAbsent(manager, apartmentId, actor.id);
      const [{ id: membershipId }] = await manager.query<{ id: string }[]>(
        'INSERT INTO apartment_members ("apartmentId","userId") VALUES ($1,$2) RETURNING id',
        [apartmentId, actor.id],
      );
      await manager.query(
        'INSERT INTO apartment_member_roles SELECT "apartmentId",$1,"roleId","isPrimary" FROM apartment_invitation_roles WHERE "subjectId"=$2',
        [membershipId, dto.invitationId],
      );
      await manager.query(
        'UPDATE apartment_invitations SET "closedAt"=now() WHERE id=$1',
        [dto.invitationId],
      );
      await this.audit.record(
        {
          scope: 'apartment',
          action: 'invitation.accept',
          apartmentId,
          membershipId,
          actorId: actor.id,
          targetId: dto.invitationId,
        },
        manager,
      );
      return { apartmentId };
    });
  }

  /** 只有所有者可单独赋予在职管理员成员管理权，撤权时关闭未决邀请。 */
  delegate(actor: ApartmentActor, id: string, enabled: boolean) {
    return this.db.transaction(async (manager) => {
      const { apartmentId } = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.OWNERSHIP_TRANSFER,
      );
      const [member] = await manager.query<{ allowed: boolean }[]>(
        `SELECT m."canManageMembers" AS allowed FROM apartment_members m
        JOIN apartment_access x USING ("apartmentId") JOIN users u ON u.id=m."userId"
        WHERE m.id=$1 AND m."apartmentId"=$2 AND m.id<>x."ownerMembershipId" AND m."endedAt" IS NULL AND
        (NOT $3 OR (m."disabledAt" IS NULL AND u."disabledAt" IS NULL AND EXISTS(
          SELECT FROM apartment_member_roles l JOIN apartment_roles r ON r.id=l."roleId" WHERE l."subjectId"=m.id AND r.system AND r.code='administrator')))`,
        [id, apartmentId, enabled],
      );
      if (!member) throw new BadRequestException('请指定本公寓在职管理员');
      if (member.allowed === enabled) return { success: true };
      await manager.query(
        'UPDATE apartment_members SET "canManageMembers"=$2 WHERE id=$1',
        [id, enabled],
      );
      if (!enabled) await this.closeInvitations(manager, id);
      return this.record(manager, actor, 'member.delegate', id, { enabled });
    });
  }

  private async closeInvitations(manager: EntityManager, id: string) {
    await manager.query(
      'UPDATE apartment_invitations SET "closedAt"=now() WHERE "inviterMembershipId"=$1 AND "closedAt" IS NULL',
      [id],
    );
  }

  /** 退出只结束本寓关系，历史岗位及经办账号保留。 */
  change(
    actor: ApartmentActor,
    id: string,
    data: AssignedRolesDto | MemberStatusDto | 'remove',
  ) {
    return this.db.transaction(async (manager) => {
      const caller = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.USER_MANAGE,
      );
      const { apartmentId, membershipId } = caller;
      if (id.toLowerCase() === membershipId)
        throw new ForbiddenException('所有者须先交接');
      const [member] = await manager.query<{ disabled: boolean }[]>(
        'SELECT "disabledAt" IS NOT NULL AS disabled FROM apartment_members WHERE id=$1 AND "apartmentId"=$2 AND "endedAt" IS NULL',
        [id, apartmentId],
      );
      if (!member) throw new NotFoundException('成员不存在');
      if (!caller.isOwner) {
        const protectedMember = await manager.query<unknown[]>(
          `SELECT 1 FROM apartment_members m JOIN apartment_access x USING ("apartmentId")
        JOIN apartment_member_roles l ON l."subjectId"=m.id JOIN apartment_roles r ON r.id=l."roleId"
        WHERE m.id=$1 AND (x."ownerMembershipId"=m.id OR m."canManageMembers" OR r.code='administrator' OR NOT r.permissions <@ $2::text[])`,
          [id, caller.permissions],
        );
        if (protectedMember.length)
          throw new ForbiddenException('不能管理所有者、管理员或更高权限成员');
      }
      if (
        data === 'remove' ||
        !('disabled' in data) ||
        member.disabled !== data.disabled
      )
        await this.closeInvitations(manager, id);
      if (data === 'remove')
        await manager.query(
          'UPDATE apartment_members SET "endedAt"=now(),"sessionVersion"="sessionVersion"+1 WHERE id=$1',
          [id],
        );
      else if ('disabled' in data) {
        if (member.disabled !== data.disabled)
          await manager.query(
            'UPDATE apartment_members SET "disabledAt"=CASE WHEN $2 THEN now() ELSE NULL END,"sessionVersion"="sessionVersion"+1 WHERE id=$1',
            [id, data.disabled],
          );
      } else {
        const ids = await this.assigned(manager, apartmentId, data, caller);
        await manager.query(
          'UPDATE apartment_members SET "canManageMembers"=false WHERE id=$1',
          [id],
        );
        await manager.query(
          'DELETE FROM apartment_member_roles WHERE "subjectId"=$1',
          [id],
        );
        await manager.query(
          'INSERT INTO apartment_member_roles SELECT $1,$2,id,n=1 FROM unnest($3::uuid[]) WITH ORDINALITY t(id,n)',
          [apartmentId, id, ids],
        );
      }
      return this.record(
        manager,
        actor,
        data === 'remove' ? 'member.remove' : 'member.update',
        id,
        { change: data },
      );
    });
  }

  /** 锁定接任账号，避免全局停用与交接同时通过。 */
  transfer(actor: ApartmentActor, id: string, password: string) {
    return this.db.transaction(async (manager) => {
      const { apartmentId, membershipId } = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.OWNERSHIP_TRANSFER,
      );
      const [credential] = await manager.query<{ passwordHash: string }[]>(
        'SELECT "passwordHash" FROM users WHERE id=$1',
        [actor.id],
      );
      if (!(await verifyPassword(password, credential.passwordHash)))
        throw new ForbiddenException('当前密码不正确');
      const rows = await manager.query<{ id: string }[]>(
        `SELECT u.id FROM apartment_members m JOIN users u ON u.id=m."userId"
 JOIN apartment_member_roles l ON l."subjectId"=m.id JOIN apartment_roles r ON r.id=l."roleId"
 WHERE m.id=$1 AND m."apartmentId"=$2 AND m."disabledAt" IS NULL AND m."endedAt" IS NULL AND u."disabledAt" IS NULL
 AND r.code='administrator' AND r.system FOR SHARE OF u`,
        [id, apartmentId],
      );
      if (!rows.length || id.toLowerCase() === membershipId)
        throw new BadRequestException('请选择本公寓其他在职管理员');
      await reserveOwnership(manager, rows[0].id, apartmentId);
      await manager.query(
        'UPDATE apartment_members SET "canManageMembers"=false WHERE id=ANY($1::uuid[])',
        [[id, membershipId]],
      );
      await manager.query(
        'UPDATE apartment_access SET "ownerMembershipId" =$2 WHERE "apartmentId"=$1',
        [apartmentId, id],
      );
      await manager.query(
        'UPDATE apartment_invitations SET "closedAt"=now() WHERE "apartmentId"=$1 AND "closedAt" IS NULL',
        [apartmentId],
      );
      return this.record(manager, actor, 'ownership.transfer', id);
    });
  }

  /** 系统岗位只读。自定义权限复用现有目录校验并记录变更前后值。 */
  saveRole(actor: ApartmentActor, dto: CreateRoleDto, id?: string) {
    return this.db.transaction(async (manager) => {
      const { apartmentId } = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.ROLE_MANAGE,
      );
      const permissions = this.roles.normalizePermissions(dto.permissions);
      const name = dto.name.trim();
      if (!name || name.length > 50 || name === '所有者')
        throw new BadRequestException('请填写有效岗位名称');
      const roleId = id ?? randomUUID();
      const [prior] = await manager.query<ApartmentRoleDto[]>(
        'SELECT name,permissions FROM apartment_roles WHERE "apartmentId"=$1 AND id=$2 AND "retiredAt" IS NULL AND NOT system',
        [apartmentId, roleId],
      );
      if (id && !prior) throw new NotFoundException('自定义角色不存在');
      const duplicate = await manager.query<unknown[]>(
        'SELECT 1 FROM apartment_roles WHERE "apartmentId"=$1 AND name=$2 AND id<>$3 AND "retiredAt" IS NULL',
        [apartmentId, name, roleId],
      );
      if (duplicate.length) throw new ConflictException('本公寓已有同名岗位');
      if (id)
        await manager.query(
          'UPDATE apartment_roles SET name=$2,permissions=$3 WHERE id=$1',
          [id, name, permissions],
        );
      else
        await manager.query(
          'INSERT INTO apartment_roles (id,"apartmentId",name,code,permissions,system) VALUES ($1,$2,$3,$4,$5,false)',
          [roleId, apartmentId, name, 'custom_' + roleId, permissions],
        );
      await manager.query(
        'UPDATE apartment_invitations SET "closedAt"=now() WHERE "closedAt" IS NULL AND id IN (SELECT "subjectId" FROM apartment_invitation_roles WHERE "roleId"=$1)',
        [roleId],
      );
      return this.record(manager, actor, 'role.save', roleId, {
        prior,
        name,
        permissions,
      });
    });
  }

  /** 已分配或仍在邀请中的岗位不能删除。历史记录保留对原岗位的引用。 */
  retireRole(actor: ApartmentActor, id: string) {
    return this.db.transaction(async (manager) => {
      const { apartmentId } = await this.sessions.lock(
        manager,
        actor,
        PERMISSIONS.ROLE_MANAGE,
      );
      const [role] = await manager.query<ApartmentRoleDto[]>(
        'SELECT name,permissions FROM apartment_roles WHERE "apartmentId"=$1 AND id=$2 AND NOT system AND "retiredAt" IS NULL',
        [apartmentId, id],
      );
      if (!role) throw new NotFoundException('自定义岗位不存在');
      const used = await manager.query<unknown[]>(
        `SELECT 1 FROM apartment_member_roles l JOIN apartment_members m ON m.id=l."subjectId"
        WHERE l."roleId"=$1 AND m."endedAt" IS NULL UNION ALL SELECT 1 FROM apartment_invitation_roles l
        JOIN apartment_invitations i ON i.id=l."subjectId" WHERE l."roleId"=$1 AND ${pending} LIMIT 1`,
        [id],
      );
      if (used.length)
        throw new ConflictException('请先调整成员岗位或撤销邀请');
      await manager.query(
        'UPDATE apartment_roles SET "retiredAt"=now() WHERE id=$1',
        [id],
      );
      return this.record(manager, actor, 'role.retire', id, {
        name: role.name,
        permissions: role.permissions,
      });
    });
  }

  /** 在当前管理事务内关联公寓和经办成员。 */
  private async record(
    manager: EntityManager,
    actor: ApartmentActor,
    action: string,
    targetId: string,
    details?: Record<string, unknown>,
  ) {
    const { apartmentId, membershipId } = actor.claims;
    await this.audit.record(
      {
        scope: 'apartment',
        action,
        actorId: actor.id,
        targetId,
        apartmentId,
        membershipId,
        details,
      },
      manager,
    );
    return { success: true };
  }
}
