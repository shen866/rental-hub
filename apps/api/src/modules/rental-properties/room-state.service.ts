import { HELD_ROOM_STATUSES } from '../apartments/entities/room.entity';
import { queryWindow, type QueryWindow } from '../../common/utils/query-window';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  businessToday,
  dateKeyOf,
  startOfDay,
} from '../../common/utils/date.util';
import { resolvePagination } from '../../common/utils/paginate';
import { WorkOrderAvailabilityService } from '../work-orders';
import { hasPermission, PERMISSIONS } from '../identity/permissions.constants';
import type {
  RoomStateQueryDto,
  RoomStatePageDto,
  RoomTimelineDto,
} from './dto/room-state.dto';
import {
  historicalRoomDay,
  projectRoomDay,
  type RoomFacts,
  type RoomHistory,
} from './room-state';
import { openBookingsOn } from './open-bookings';

const maxDays = 62;
const maxCells = 10000;
type FactRow = Omit<RoomTimelineDto, 'days'> &
  Omit<RoomFacts, 'blocked'> & { history: RoomHistory[] };
const visibleRooms = `FROM rooms r WHERE r."deletedAt" IS NULL
  AND (r."importBatchId" IS NULL OR r."managedAt" IS NOT NULL)
  AND ($1::uuid[] IS NULL OR r.id=ANY($1::uuid[]))`;

@Injectable()
export class RoomStateService {
  constructor(
    private readonly db: DataSource,
    private readonly workOrders: WorkOrderAvailabilityService,
  ) {}

  /** 同一公寓、同一事务快照内分页读取。时间轴按上海业务日展开，不逐日、逐房访问数据库。 */
  list(
    query: RoomStateQueryDto,
    permissions: string[],
  ): Promise<RoomStatePageDto> {
    if (!hasPermission(permissions, PERMISSIONS.ROOM_VIEW))
      throw new ForbiddenException('缺少房源查看权限');
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    const leaseView = hasPermission(permissions, PERMISSIONS.LEASE_VIEW);
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const [{ total, instant }] = await manager.query<
        { total: number; instant: Date }[]
      >(`SELECT count(*)::int AS total, now() AS instant ${visibleRooms}`, [
        query.roomId ? [query.roomId] : null,
      ]);
      const businessDay = businessToday(instant);
      const days = businessDays(query, businessDay, take);
      if (skip >= total) return { businessDay, total, items: [] };
      const rows = await this.readFacts(
        manager,
        query.roomId ? [query.roomId] : undefined,
        skip,
        take,
        days[0],
        businessDay,
      );
      const items = await this.timelines(
        manager,
        rows,
        days,
        businessDay,
        leaseView,
      );
      return { businessDay, total, items };
    });
  }

  /** 按当日房态统计实际占用，已到交房日且无有效占用租约的房间不再计入。 */
  async summary(
    manager: EntityManager,
    keyword: string | undefined,
    today: string,
  ) {
    const [counts] = await manager.query<
      { total: number; vacant: number; occupied: number }[]
    >(
      `
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE r.status='VACANT')::int AS vacant,
        count(*) FILTER (WHERE
          (r.status::text=ANY($3::text[]) AND
            (r.status<>'PENDING_MOVE_OUT' OR r."handoverOn" IS NULL OR r."handoverOn">$4::date))
          OR EXISTS (SELECT FROM leases l WHERE l."roomId"=r.id AND l."occupiesRoom" AND l."deletedAt" IS NULL
            AND NOT EXISTS (SELECT FROM lease_import_handovers i WHERE i."leaseId"=l.id AND i."managementStatus"='STAGED'))
        )::int AS occupied
      ${visibleRooms}
        AND ($2::text IS NULL OR strpos(lower(r."roomNo"),lower($2))>0)`,
      [null, keyword ?? null, HELD_ROOM_STATUSES, today],
    );
    return counts;
  }

  /** 组合下按公寓、楼层、房号和主键排序，只对这一页的候选房间展开房态。 */
  async window(
    manager: EntityManager,
    window: QueryWindow,
    permissions: string[],
    today: string,
    vacantOnly: boolean,
  ) {
    if (!hasPermission(permissions, PERMISSIONS.ROOM_VIEW))
      throw new ForbiddenException('缺少房源查看权限');
    const page = await queryWindow<{ id: string }, { vacant: number }>(
      manager,
      window,
      `
      SELECT r.id,r."apartmentId"::text||':'||coalesce(lpad((2147483647::bigint-r.floor)::text,10,'0'),'Z')||':'||r."roomNo"||':'||r.id AS "sortKey",
        r.status='VACANT' AS vacant ${visibleRooms}
        AND ($2::text IS NULL OR strpos(lower(r."roomNo"),lower($2))>0)
        AND (NOT $3::boolean OR r.status='VACANT')`,
      [null, window.keyword ?? null, vacantOnly],
      'count(*) FILTER (WHERE vacant)::int AS vacant',
    );
    const ids = page.items.map((item) => item.id);
    const rows = ids.length
      ? await this.readFacts(manager, ids, 0, ids.length, today, today)
      : [];
    const data = await this.timelines(
      manager,
      rows,
      [today],
      today,
      hasPermission(permissions, PERMISSIONS.LEASE_VIEW),
    );
    const byId = new Map(data.map((item) => [item.roomId, item]));
    return {
      ...page,
      items: page.items.map(({ sortKey, id }) => ({
        sortKey,
        ...byId.get(id)!,
      })),
    };
  }

  /** 日历与组合列表共享同一快照中的工单限制、履约信息与日期边界。 */
  private async timelines(
    manager: EntityManager,
    rows: FactRow[],
    days: string[],
    businessDay: string,
    leaseView: boolean,
  ) {
    if (!rows.length) return [];
    const blocked = new Set(
      days.at(-1)! >= businessDay
        ? await this.workOrders.blockedRoomIds(undefined, undefined, manager)
        : [],
    );
    return rows.map(
      ({ roomId, roomNo, floor, apartmentId, history, ...row }) => {
        const facts = { ...row, blocked: blocked.has(roomId) };
        return {
          apartmentId,
          roomId,
          roomNo,
          floor,
          days: days.map((day) =>
            day < businessDay
              ? historicalRoomDay(
                  day,
                  history.find((h) => h.since <= day),
                )
              : projectRoomDay(facts, day, businessDay, leaseView),
          ),
        };
      },
    );
  }

  /** 先选房再关联唯一占用、预订和计划。历史仅取窗口内的变更及窗口开始前最后一个日终状态。 */
  private readFacts(
    manager: EntityManager,
    roomIds: string[] | undefined,
    skip: number,
    take: number,
    from: string,
    today: string,
  ) {
    return manager.query<FactRow[]>(
      `
      WITH page AS (SELECT r.* ${visibleRooms}
        ORDER BY r.floor DESC NULLS LAST,r."roomNo",r.id LIMIT $2 OFFSET $3)
      SELECT r.id AS "roomId",r."apartmentId",r."roomNo",r.floor,r.status,r."handoverOn"::text,
        a."canRent",m."startDate"::text AS "masterStart",m."endDate"::text AS "masterEnd",
        l.id AS "leaseId",l.status AS "contractStatus",l."startDate"::text,l."endDate"::text,
        c."terminateDate"::text AS checkout,t."handoverDate"::text AS "transferOut",
        (SELECT min(p."handoverDate")::text FROM lease_transfer_plans p WHERE p."targetRoomId"=r.id) AS "transferIn",
        b.id AS "bookingId",b."checkInDate"::text,
        EXISTS(SELECT FROM leases s JOIN lease_import_handovers i ON i."leaseId"=s.id
          WHERE s."roomId"=r.id AND s."deletedAt" IS NULL AND i."managementStatus"='STAGED' AND (s."occupiesRoom" OR i.occupancy='在住')) AS staged,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('since',h.since,'status',h.status,'handoverOn',h."handoverOn") ORDER BY h.since DESC)
          FROM room_operating_history h WHERE $4::date<$5::date AND h."roomId"=r.id AND h.since<$5::date
          AND (h.since>=$4::date OR h.since=(SELECT max(prev.since) FROM room_operating_history prev
            WHERE prev."roomId"=r.id AND prev.since<$4::date))), '[]'::jsonb) AS history
      FROM page r JOIN apartment_overview a ON a.id=r."apartmentId"
      LEFT JOIN master_leases m ON m.id=a."currentMasterLeaseId"
      LEFT JOIN leases l ON l."roomId"=r.id AND l."occupiesRoom" AND l."deletedAt" IS NULL
        AND NOT EXISTS (SELECT FROM lease_import_handovers i WHERE i."leaseId"=l.id AND i."managementStatus"='STAGED')
      LEFT JOIN lease_checkout_plans c ON c."leaseId"=l.id
      LEFT JOIN lease_transfer_plans t ON t."leaseId"=l.id
      LEFT JOIN LATERAL (SELECT * FROM (${openBookingsOn('$5::date')}) active WHERE active."roomId"=r.id
        ORDER BY active."checkInDate" DESC,active.id LIMIT 1) b ON true
      ORDER BY r.floor DESC NULLS LAST,r."roomNo",r.id`,
      [roomIds ?? null, take, skip, from, today],
    );
  }
}

/** 闭区间按日历日递增，限制单次响应体积。 */
function businessDays(query: RoomStateQueryDto, today: string, take: number) {
  const from = query.from ?? today;
  const start = startOfDay(from);
  const count = startOfDay(query.to ?? from).diff(start, 'day') + 1;
  if (count < 1 || count > maxDays || !Number.isInteger(count))
    throw new BadRequestException('请选择连续 1 至 62 个业务日');
  if (count * take > maxCells)
    throw new BadRequestException(
      '房间与日期组合过多，请缩短时间范围或减少每页房间数',
    );
  return Array.from({ length: count }, (_, i) =>
    dateKeyOf(start.add(i, 'day').toDate()),
  );
}
