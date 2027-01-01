import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  queryWindow,
  type QueryWindow,
} from '../../../common/utils/query-window';
import { In } from 'typeorm';
import { DepositType } from '../../deposit-accounts/entities/deposit.entity';
import { BillCategory } from '../entities/receivable.types';
import { collectibleAmount } from '../utils/bill-amounts';
import { addMoney } from '../../../common/utils/money.util';
import { Bill } from '../entities/bill.entity';
import { StatementView } from '../dto/bill-statement.dto';
import { statementAmounts, statementViews } from './statement-amounts';

type StatementRow = {
  status: StatementView;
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
  /** 按本页租约批量读取房租押金待收。退还和抵扣不等于新应收。 */
  async roomDepositDues(manager: EntityManager, leaseIds: string[]) {
    const dues = new Map<string, number>();
    if (!leaseIds.length) return dues;
    const bills = await manager.find(Bill, {
      select: {
        leaseId: true,
        status: true,
        confirmedAmount: true,
        totalAmount: true,
        paidAmount: true,
      },
      where: {
        leaseId: In(leaseIds),
        category: BillCategory.DEPOSIT,
        depositType: DepositType.ROOM,
      },
    });
    for (const b of bills)
      dues.set(
        b.leaseId,
        addMoney(dues.get(b.leaseId) ?? 0, collectibleAmount(b)),
      );
    return dues;
  }

  /** 先按整单计算，再筛选和排序。分页、待收金额与待退金额来自同一份归集结果。 */
  window(
    manager: EntityManager,
    window: QueryWindow,
    month?: string,
    view?: StatementView,
    filter?: {
      from?: string;
      to?: string;
      kind?: string;
      leaseId?: string;
      today: string;
    },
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
    if (filter?.leaseId)
      amounts.andWhere('statement."leaseId"=:leaseId', {
        leaseId: filter.leaseId,
      });
    if (filter?.from)
      amounts.andWhere('statement."dueDate">=:start', { start: filter.from });
    if (filter?.to)
      amounts.andWhere('statement."dueDate"<=:endDate', { endDate: filter.to });
    // 按费用筛选整单，不在汇总前排除同单其他费用。
    if (filter?.kind === '逾期')
      amounts.andWhere('statement."dueDate"<:today', { today: filter.today });
    else if (filter?.kind === '水电')
      amounts.andHaving(
        "bool_or(bill.category='UTILITY' AND bill.status!='VOID')",
      );
    else if (filter?.kind && filter.kind !== '全部' && filter.kind !== '已核销')
      amounts.andHaving("bool_or(bill.name=:fee AND bill.status!='VOID')", {
        fee: filter.kind,
      });
    const predicate =
      filter?.kind === '已核销'
        ? statementViews.WRITTEN_OFF
        : filter?.kind === '逾期'
          ? statementViews.COLLECTIBLE
          : view
            ? statementViews[view]
            : 'TRUE';
    const [sql, params] = amounts.getQueryAndParameters();
    const todayIndex = params.push(filter?.today ?? null);
    return queryWindow<
      StatementRow,
      { collectibleAmount: number; refundAmount: number }
    >(
      manager,
      window,
      `
      SELECT id,ref,"leaseId","roomNo","tenantName","dueDate","totalAmount",paid AS "paidAmount",
        CASE WHEN collectible>0 THEN CASE WHEN partial THEN 'PARTIAL' ELSE 'UNPAID' END
             WHEN refund>0 THEN 'REFUND' WHEN voided THEN 'VOID' WHEN written THEN 'WRITTEN_OFF'
             WHEN pending THEN 'PENDING' ELSE 'PAID' END AS status,
        collectible AS "collectibleAmount",refund AS "refundAmount",CASE
          WHEN collectible>0 AND "dueDate"::date < $${todayIndex}::date THEN '0:'
          WHEN collectible=0 AND refund=0 AND NOT written AND pending THEN '2:'
          ELSE '1:' END||"dueDate"||':'||coalesce(lpad(substring(ref from '[0-9]+$'),20,'0'),'')||':'||ref||':'||id AS "sortKey"
      FROM (${sql}) s WHERE ${predicate}`,
      params,
      `coalesce(sum("collectibleAmount"),0)::float8 AS "collectibleAmount",
       coalesce(sum("refundAmount"),0)::float8 AS "refundAmount"`,
    );
  }
}
