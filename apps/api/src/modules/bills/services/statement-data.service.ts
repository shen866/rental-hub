import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  queryWindow,
  type QueryWindow,
} from '../../../common/utils/query-window';
import { Bill } from '../entities/bill.entity';
import { StatementView } from '../dto/bill-statement.dto';
import { statementAmounts, statementViews } from './statement-amounts';

type StatementRow = {
  id: string;
  ref: string;
  leaseId: string;
  roomNo: string | null;
  tenantName: string | null;
  dueDate: string;
  totalAmount: number;
  paidAmount: number;
  collectibleAmount: number;
  refundAmount: number;
};

@Injectable()
export class StatementDataService {
  /** 先按整单计算，再筛选和排序。分页、待收金额与待退金额来自同一份归集结果。 */
  window(
    manager: EntityManager,
    window: QueryWindow,
    month?: string,
    view?: StatementView,
  ) {
    const amounts = statementAmounts(manager.getRepository(Bill), month)
      .addSelect('statement.ref', 'ref')
      .addSelect('statement."leaseId"', 'leaseId')
      .addSelect('statement."dueDate"::text', 'dueDate')
      .addSelect('min(room."roomNo")', 'roomNo')
      .addSelect('min(tenant.name)', 'tenantName')
      .addSelect('sum(issuance."issuedAmount")', 'totalAmount');
    if (window.keyword)
      amounts.andWhere(
        `(strpos(lower(room."roomNo"), lower(:term))>0 OR strpos(lower(tenant.name),lower(:term))>0 OR strpos(lower(statement.ref),lower(:term))>0)`,
        { term: window.keyword },
      );
    const [sql, params] = amounts.getQueryAndParameters();
    return queryWindow<
      StatementRow,
      { collectibleAmount: number; refundAmount: number }
    >(
      manager,
      window,
      `
      SELECT id,ref,"leaseId","roomNo","tenantName","dueDate","totalAmount",paid AS "paidAmount",
        collectible AS "collectibleAmount",refund AS "refundAmount","dueDate"||':'||id AS "sortKey"
      FROM (${sql}) s WHERE ${view ? statementViews[view] : 'TRUE'}`,
      params,
      `coalesce(sum("collectibleAmount"),0)::float8 AS "collectibleAmount",
       coalesce(sum("refundAmount"),0)::float8 AS "refundAmount"`,
    );
  }
}
