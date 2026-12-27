import { receiptFlowsSql } from '../bills';
import { disbursementFlowsSql } from '../expenses';
import { bookingFlowsSql } from '../bookings';
import { exitFlowsSql } from '../master-leases';
import { BadRequestException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { resolvePagination } from '../../common/utils/paginate';
import {
  hasPermission,
  PERMISSIONS as P,
} from '../identity/permissions.constants';
import type { FlowQueryDto, FlowResultDto } from './dto/flow.dto';

/** 流水含押金。退款独立按发生日入账，合计与分页共享同一条语句的快照。 */
export async function readFlows(
  db: DataSource,
  q: FlowQueryDto,
  permissions: string[],
) {
  if (q.from > q.to) throw new BadRequestException('起始日期不能晚于截止日期');
  const sql = [receiptFlowsSql];
  if (hasPermission(permissions, P.EXPENSE_VIEW))
    sql.push(disbursementFlowsSql);
  if (
    hasPermission(permissions, P.LEASE_VIEW) ||
    hasPermission(permissions, P.LEASE_MANAGE)
  )
    sql.push(bookingFlowsSql);
  if (hasPermission(permissions, P.MASTER_LEASE_VIEW)) sql.push(exitFlowsSql);
  const { skip, take } = resolvePagination(q.page, q.pageSize);
  const [result] = await db.query<FlowResultDto[]>(
    `WITH filtered AS (
 SELECT * FROM (${sql.join(' UNION ALL ')}) entries
 WHERE at>=($1::date::timestamp AT TIME ZONE 'Asia/Shanghai') AND at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Shanghai')
 AND amount<>0 AND ($3::text IS NULL OR kind=$3) AND ($4::text IS NULL OR method=$4)
 AND ($5::text IS NULL OR CASE WHEN amount>0 THEN '收入' ELSE '支出' END=$5)
 AND strpos(lower(concat_ws(' ',title,kind,note,id)),lower($6))>0
 ), page AS (SELECT * FROM filtered ORDER BY at DESC,id DESC,kind DESC,source DESC LIMIT $7 OFFSET $8)
 SELECT count(*)::int total,coalesce(sum(amount) FILTER (WHERE amount>0),0)::float8 income,
 coalesce(-sum(amount) FILTER (WHERE amount<0),0)::float8 expense,
 coalesce((SELECT json_agg(json_strip_nulls(row_to_json(page)) ORDER BY at DESC,id DESC,kind DESC,source DESC) FROM page),'[]') items FROM filtered`,
    [
      q.from,
      q.to,
      q.kind,
      q.method,
      q.direction,
      q.keyword?.trim() ?? '',
      take,
      skip,
    ],
  );
  return result;
}
