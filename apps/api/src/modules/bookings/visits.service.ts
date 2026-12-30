import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { ApartmentSessionService } from '../identity';
import { PERMISSIONS } from '../identity/permissions.constants';
import { resolvePagination } from '../../common/utils/paginate';
import type { User } from '../identity/entities/user.entity';
import type {
  VisitDto,
  VisitInputDto,
  UpdateVisitDto,
  VisitQueryDto,
} from './dto/visit.dto';

@Injectable()
export class VisitsService {
  constructor(
    private readonly db: DataSource,
    private readonly sessions: ApartmentSessionService,
  ) {}
  /** 账号预约按本人隔离，存量预约按原公寓权限隔离。设置仅对当前事务有效。 */
  private async authorize(
    manager: EntityManager,
    userId: string,
    write: boolean,
  ) {
    const ids = await this.sessions.authorizedApartments(manager, userId, [
      PERMISSIONS.ROOM_VIEW,
      write ? PERMISSIONS.LEASE_MANAGE : PERMISSIONS.LEASE_VIEW,
    ]);
    if (!ids.length) throw new ForbiddenException('没有可办理带看的公寓权限');
    await manager.query(
      "SELECT set_config('app.visit_actor',$1,true),set_config('app.visit_apartments',$2,true)",
      [userId, ids],
    );
    return ids;
  }
  async finish(
    manager: EntityManager,
    userId: string,
    apartmentId: string,
    id: string,
    phone: string,
  ) {
    const ids = await this.authorize(manager, userId, true);
    if (!ids.includes(apartmentId))
      throw new ForbiddenException('无权在目标公寓转入带看');
    const [, count] = await manager.query<[unknown[], number]>(
      `UPDATE account_visits SET "closedAt"=now(),version=version+1 WHERE id=$1 AND phone=$2 AND "closedAt" IS NULL`,
      [id, phone],
    );
    if (count) return;
    const [, legacy] = await manager.query<[unknown[], number]>(
      `UPDATE leasing_visits SET "closedAt"=now(),version=version+1 WHERE id=$1 AND phone=$2 AND "closedAt" IS NULL AND "scopeId"=ANY($3::uuid[])`,
      [id, phone, ids],
    );
    if (!legacy) throw new ConflictException('来源带看已变化，请核对手机号');
  }
  /** 未结束的预约排在前面，关闭后仍能回查原跟进记录。 */
  list(query: VisitQueryDto, user: User) {
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      await this.authorize(manager, user.id, false);
      const managed = await this.sessions.authorizedApartments(
        manager,
        user.id,
        [PERMISSIONS.ROOM_VIEW, PERMISSIONS.LEASE_MANAGE],
      );
      const fields =
        'id,"contactName",phone,note,region,layout,"minRent","maxRent","startsAt","closedAt",version';
      const [{ total }] = await manager.query<{ total: number }[]>(
        'SELECT ((SELECT count(*) FROM account_visits)+(SELECT count(*) FROM leasing_visits))::int AS total',
      );
      const items = await manager.query<VisitDto[]>(
        `
 SELECT * FROM (
 SELECT ${fields},NULL::text AS "originalRoomNo",cardinality($3::uuid[])>0 AS "canManage" FROM account_visits
 UNION ALL SELECT ${fields},"originalRoomNo","scopeId"=ANY($3::uuid[]) FROM leasing_visits
 ) v ORDER BY "closedAt" IS NOT NULL,"startsAt",id LIMIT $1 OFFSET $2`,
        [take, skip, managed],
      );
      return {
        items: items.map((row) => ({
          ...row,
          region: row.region ?? undefined,
          layout: row.layout ?? undefined,
          minRent: row.minRent ?? undefined,
          maxRent: row.maxRent ?? undefined,
        })),
        total,
      };
    });
  }
  /** 登记账号下的租房意向。跟进时可保留已经过去的原预约时间。 */
  async save(
    input: VisitInputDto,
    user: User,
    change?: { id: string; dto: UpdateVisitDto },
  ) {
    return this.db.transaction(async (manager) => {
      await this.authorize(manager, user.id, true);
      const time = new Date(input.startsAt);
      const closing = change?.dto.closed ?? false;
      const existing = change
        ? (
            await manager.query<{ startsAt: Date; legacy: boolean }[]>(
              'SELECT "startsAt",false AS legacy FROM account_visits WHERE id=$1 AND "closedAt" IS NULL UNION ALL SELECT "startsAt",true FROM leasing_visits WHERE id=$1 AND "closedAt" IS NULL',
              [change.id],
            )
          )[0]
        : undefined;
      if (change && !existing)
        throw new NotFoundException('带看已结束或不存在');
      if (!closing && existing?.startsAt.getTime() !== time.getTime()) {
        if (time.getTime() < Date.now())
          throw new BadRequestException('请选择未来的带看时间');
      }
      if (
        input.minRent != null &&
        input.maxRent != null &&
        input.minRent > input.maxRent
      )
        throw new BadRequestException('最低月租不能超过最高月租');
      const args = [
        input.region?.trim() || null,
        input.layout?.trim() || null,
        input.minRent ?? null,
        input.maxRent ?? null,
        input.contactName.trim(),
        input.phone,
        time,
        input.note.trim(),
        user.id,
      ];
      try {
        const rows = change
          ? await manager
              .query<[{ id: string }[], number]>(
                `UPDATE ${existing?.legacy ? 'leasing_visits' : 'account_visits'} SET region=$1,layout=$2,"minRent"=$3,"maxRent"=$4,"contactName"=$5,phone=$6,"startsAt"=$7,note=$8,"operatorId"=$9,version=version+1,"closedAt"=CASE WHEN $10 THEN now() END WHERE id=$11 AND version=$12 AND "closedAt" IS NULL RETURNING id`,
                [...args, closing, change.id, change.dto.version],
              )
              .then(([items]) => items)
          : await manager.query<{ id: string }[]>(
              `INSERT INTO account_visits (region,layout,"minRent","maxRent","contactName",phone,"startsAt",note,"operatorId") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
              args,
            );
        if (!rows.length) throw new ConflictException('带看已被修改，请刷新');
        return { success: true };
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === '23505')
          throw new ConflictException('该手机号同一时间已有带看，请调整时间');
        throw error;
      }
    });
  }
}
