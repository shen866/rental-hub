import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { queryWindow, type QueryWindow } from '../../common/utils/query-window';
import { StatementDataService } from '../bills';
import { LeaseQueryService } from '../leases';
import type { WorkspaceLeasesQueryDto } from './workspace.dto';

/** 跨域工作台读模型。仅在获授权的押金视图中联查余额，过滤和汇总共用同一范围。 */
@Injectable()
export class WorkspaceLeasesService {
  constructor(
    private readonly leases: LeaseQueryService,
    private readonly statements: StatementDataService,
  ) {}
  /** 预约退房优先，同组按到期日排序。计划和到期角标均只计仍占房的租约。 */
  async window(
    manager: EntityManager,
    window: QueryWindow,
    today: string,
    view: NonNullable<WorkspaceLeasesQueryDto['view']>,
    ledger = false,
    filters: Pick<WorkspaceLeasesQueryDto, 'sortBy' | 'startPeriod'> = {},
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
        depositAmount?: number;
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
          ${ledger ? 'l."depositAmount"::float AS "depositAmount", balances.*,' : ''}
          ${leaseSortKey(filters.sortBy)} AS "sortKey"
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
        AND ($4::text IS NULL OR ($4='WEEK' AND date_trunc('week',l."startDate"::timestamp)=date_trunc('week',$1::date::timestamp))
        OR ($4='MONTH' AND date_trunc('month',l."startDate"::timestamp)=date_trunc('month',$1::date::timestamp)))
        AND ($2::text IS NULL OR strpos(lower(r."roomNo"),lower($2))>0 OR strpos(lower(t.name),lower($2))>0 OR strpos(lower(l.ref),lower($2))>0 OR t.phone=$2)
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
      [today, window.keyword ?? null, view, filters.startPeriod ?? null],
      `count(*) FILTER (WHERE expiring)::int AS expiring,count("checkoutDate")::int AS planned,count(*) FILTER (WHERE "expiringSoon")::int AS "expiringSoon"
      ${ledger ? ',sum("roomBalance")::float AS "roomTotal", sum("keyBalance")::float AS "keyTotal"' : ''}`,
    );
    const dues = ledger
      ? await this.statements.roomDepositDues(
          manager,
          result.items.map((item) => item.id),
        )
      : undefined;
    const rents = await this.leases.monthlyRents(
      manager,
      result.items.map((item) => item.id),
      today,
    );
    return {
      ...result,
      items: result.items.map((item) => ({
        ...item,
        ...(dues ? { depositDueAmount: dues.get(item.id) ?? 0 } : {}),
        monthlyRent: rents.get(item.id)!,
      })),
    };
  }
}

/** 跨公寓游标按字节比较。逐段编码房号中的数字长度，同号再按签约时间和主键稳定排序。 */
function leaseSortKey(sortBy: WorkspaceLeasesQueryDto['sortBy']) {
  const signed = `lpad((999999999999999999-extract(epoch from l."createdAt")*1000000)::bigint::text,18,'0')||':'||l.id`;
  if (sortBy === 'SIGNED') return signed;
  if (sortBy === 'ROOM')
    return `coalesce((SELECT string_agg(CASE WHEN part[1] ~ '^[0-9]' THEN
 '0'||lpad(length(ltrim(part[1],'0'))::text,10,'0')||ltrim(part[1],'0') ELSE lower(part[1]) END,'' ORDER BY ord)
 FROM regexp_matches(r."roomNo",'[0-9]+|[^0-9]+','g') WITH ORDINALITY AS tokens(part,ord)), '')||chr(1)||${signed}`;
  return `(CASE WHEN p."leaseId" IS NOT NULL THEN '0' ELSE '1' END)||':'||coalesce(l."endDate"::text,'9999-12-31')||':'||l.id`;
}
