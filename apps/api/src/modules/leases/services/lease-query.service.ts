import {
  queryWindow,
  type QueryWindow,
} from '../../../common/utils/query-window';
import type { EntityManager } from 'typeorm';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FindOptionsRelations,
  ILike,
  In,
  IsNull,
  LessThanOrEqual,
  Raw,
  Repository,
} from 'typeorm';
import {
  Lease,
  monthlyLeaseAmount,
  leaseRentOn,
} from '../entities/lease.entity';

@Injectable()
export class LeaseQueryService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
  ) {}

  /** 预约退房优先，同组按到期日排序。计划和到期角标均只计仍占房的租约。 */
  async window(
    manager: EntityManager,
    window: QueryWindow,
    today: string,
    view:
      | 'ALL'
      | 'PENDING_MOVE_IN'
      | 'IN_EFFECT'
      | 'ENDING_SOON'
      | 'PENDING_CHECKOUT'
      | 'EXPIRED'
      | 'ENDED'
      | 'OCCUPIED'
      | 'EXPIRING'
      | 'CHECKOUT'
      | 'URGENT'
      | 'DEPOSITS'
      | 'HELD'
      | 'RETURNED'
      | 'UNCHARGED',
    ledger = false,
  ) {
    const result = await queryWindow<
      {
        id: string;
        ref: string;
        roomId: string;
        roomNo: string | null;
        tenantName: string | null;
        startDate: string;
        endDate: string | null;
        status: string;
        occupiesRoom: boolean;
        checkoutDate: string | null;
        transferDate: string | null;
        expiring: boolean;
        expiringSoon: boolean;
        roomBalance?: number;
        keyBalance?: number;
        received?: number;
      },
      {
        expiring: number;
        planned: number;
        expiringSoon: number;
        roomTotal?: number;
        keyTotal?: number;
      }
    >(
      manager,
      window,
      `
      SELECT * FROM (
        SELECT l.id,l.ref,l."roomId",r."roomNo",t.name AS "tenantName",l."startDate"::text,l."endDate"::text,
          l.status,l."occupiesRoom",p."terminateDate"::text AS "checkoutDate",tr."handoverDate"::text AS "transferDate",
          (l."occupiesRoom" AND l."endDate" BETWEEN $1::date AND $1::date+30) IS TRUE AS expiring,
          (l."occupiesRoom" AND l."endDate" BETWEEN $1::date AND $1::date+7) IS TRUE AS "expiringSoon",
          ${ledger ? 'balances.*,' : ''}
          (CASE WHEN p."leaseId" IS NOT NULL THEN '0' ELSE '1' END)||':'||coalesce(l."endDate"::text,'9999-12-31')||':'||l.id AS "sortKey"
        FROM leases l LEFT JOIN rooms r ON r.id=l."roomId" AND r."deletedAt" IS NULL
        LEFT JOIN tenants t ON t.id=l."tenantId" AND t."deletedAt" IS NULL
        LEFT JOIN lease_transfer_plans tr ON tr."leaseId"=l.id AND l."occupiesRoom"
        LEFT JOIN lease_checkout_plans p ON p."leaseId"=l.id AND l."occupiesRoom"
        ${
          ledger
            ? `CROSS JOIN LATERAL (
          SELECT COALESCE(sum("paidAmount"-"refundedAmount"-"deductedAmount") FILTER (WHERE type='ROOM'),0) AS "roomBalance",
          COALESCE(sum("paidAmount"-"refundedAmount"-"deductedAmount") FILTER (WHERE type='KEY'),0) AS "keyBalance",
          COALESCE(sum("paidAmount") FILTER (WHERE type='ROOM'),0) AS received FROM deposits WHERE "leaseId"=l.id AND "deletedAt" IS NULL
        ) balances`
            : ''
        }
        WHERE l."deletedAt" IS NULL AND NOT EXISTS (SELECT FROM lease_import_handovers h
          WHERE h."leaseId"=l.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED')
        AND ($2::text IS NULL OR strpos(lower(r."roomNo"),lower($2))>0 OR strpos(lower(t.name),lower($2))>0 OR strpos(lower(l.ref),lower($2))>0)
      ) matches WHERE $3='ALL' OR ($3='OCCUPIED' AND "occupiesRoom")
      OR $3 = CASE
        WHEN NOT "occupiesRoom" THEN 'ENDED'
        WHEN "startDate"::date > $1::date THEN 'PENDING_MOVE_IN'
        WHEN "checkoutDate" IS NOT NULL THEN 'PENDING_CHECKOUT'
        WHEN "endDate"::date < $1::date THEN 'EXPIRED'
        WHEN "expiringSoon" THEN 'ENDING_SOON'
        ELSE 'IN_EFFECT'
      END
      OR ($3='URGENT' AND ("expiringSoon" OR "checkoutDate" IS NOT NULL))
      ${ledger ? `OR (("occupiesRoom" OR received>0 OR "keyBalance">0) AND ($3='DEPOSITS' OR ($3='HELD' AND "roomBalance">0) OR ($3='RETURNED' AND received>0 AND "roomBalance"=0) OR ($3='UNCHARGED' AND received=0)))` : ''}
      OR ($3='EXPIRING' AND expiring) OR ($3='CHECKOUT' AND "checkoutDate" IS NOT NULL)`,
      [today, window.keyword ?? null, view],
      `count(*) FILTER (WHERE expiring)::int AS expiring,count("checkoutDate")::int AS planned,count(*) FILTER (WHERE "expiringSoon")::int AS "expiringSoon"
      ${ledger ? ',sum("roomBalance")::float AS "roomTotal", sum("keyBalance")::float AS "keyTotal"' : ''}`,
    );
    const leases = result.items.length
      ? await manager.findBy(Lease, {
          id: In(result.items.map((item) => item.id)),
        })
      : [];
    const rents = new Map(
      leases.map((l) => [
        l.id,
        monthlyLeaseAmount(l, today, leaseRentOn(l, today)),
      ]),
    );
    return {
      ...result,
      items: result.items.map((item) => ({
        ...item,
        monthlyRent: rents.get(item.id)!,
      })),
    };
  }

  findById(
    id: string,
    relations?: FindOptionsRelations<Lease>,
  ): Promise<Lease | null> {
    return this.leasesRepository.findOne({
      where: {
        id,
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations,
    });
  }

  /** 补抄续租首期时批量加载上期租约，沿用单条查询的迁入可见范围。 */
  findReadingOwners(ids: string[]) {
    return this.leasesRepository.find({
      where: {
        id: In(ids),
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations: { room: { apartment: true } },
    });
  }

  /** 批量查询当前页租客占用的房间，包含到期未退的租约。 */
  findEffectiveByTenantIds(tenantIds: string[]): Promise<Lease[]> {
    if (tenantIds.length === 0) return Promise.resolve([]);
    return this.leasesRepository.find({
      where: {
        tenantId: In(tenantIds),
        occupiesRoom: true,
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations: { room: { apartment: true } },
      order: { startDate: 'DESC', id: 'ASC' },
    });
  }

  /** 查询全部在管的生效租约，可按公寓和房间号缩小抄表范围。 */
  findActive(
    relations?: FindOptionsRelations<Lease>,
    filter?: { apartmentId?: string; keyword?: string },
  ): Promise<Lease[]> {
    const room = {
      ...(filter?.apartmentId ? { apartmentId: filter.apartmentId } : {}),
      ...(filter?.keyword ? { roomNo: ILike(`%${filter.keyword}%`) } : {}),
    };
    return this.leasesRepository.find({
      where: {
        ...(Object.keys(room).length ? { room } : {}),
        occupiesRoom: true,
        legacyStage: IsNull(),
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations,
      order: { startDate: 'DESC' },
    });
  }

  /** 当日现场抄表归属实际占房的租约；起租前的读数可无租约。 */
  findByRoomOnDate(roomId: string, date: Date): Promise<Lease | null> {
    return this.leasesRepository.findOne({
      where: {
        roomId,
        occupiesRoom: true,
        startDate: LessThanOrEqual(date),
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
    });
  }
}
