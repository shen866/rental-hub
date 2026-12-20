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
import { Lease } from '../entities/lease.entity';

@Injectable()
export class LeaseQueryService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
  ) {}

  /** 组合列表按起租日倒序，同日按租约主键排序。计划和到期角标均只计仍占房的租约。 */
  window(
    manager: EntityManager,
    window: QueryWindow,
    today: string,
    view: 'ALL' | 'OCCUPIED' | 'EXPIRING' | 'CHECKOUT',
  ) {
    return queryWindow<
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
        expiring: boolean;
      },
      { expiring: number; planned: number }
    >(
      manager,
      window,
      `
      SELECT * FROM (
        SELECT l.id,l.ref,l."roomId",r."roomNo",t.name AS "tenantName",l."startDate"::text,l."endDate"::text,
          l.status,l."occupiesRoom",p."terminateDate"::text AS "checkoutDate",
          (l."occupiesRoom" AND l."endDate" BETWEEN $1::date AND $1::date+30) IS TRUE AS expiring,
          lpad((date '9999-12-31'-l."startDate")::text,8,'0')||':'||l.id AS "sortKey"
        FROM leases l LEFT JOIN rooms r ON r.id=l."roomId" AND r."deletedAt" IS NULL
        LEFT JOIN tenants t ON t.id=l."tenantId" AND t."deletedAt" IS NULL
        LEFT JOIN lease_checkout_plans p ON p."leaseId"=l.id AND l."occupiesRoom"
        WHERE l."deletedAt" IS NULL AND NOT EXISTS (SELECT FROM lease_import_handovers h
          WHERE h."leaseId"=l.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED')
        AND ($2::text IS NULL OR strpos(lower(r."roomNo"),lower($2))>0 OR strpos(lower(t.name),lower($2))>0 OR strpos(lower(l.ref),lower($2))>0)
      ) matches WHERE $3='ALL' OR ($3='OCCUPIED' AND "occupiesRoom")
      OR ($3='EXPIRING' AND expiring) OR ($3='CHECKOUT' AND "checkoutDate" IS NOT NULL)`,
      [today, window.keyword ?? null, view],
      'count(*) FILTER (WHERE expiring)::int AS expiring,count("checkoutDate")::int AS planned',
    );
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

  /** 上游退出使用占用口径，包含待首款与退租中的租约。 */
  findOccupyingByApartment(apartmentId: string): Promise<Lease[]> {
    return this.leasesRepository.find({
      where: {
        occupiesRoom: true,
        room: { apartmentId },
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations: { room: true },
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
