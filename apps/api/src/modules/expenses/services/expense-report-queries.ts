import { reportContractsSql } from '../../master-leases';
import { EntityManager, In, IsNull } from 'typeorm';
import { dateKeyOf } from '../../../common/utils/date.util';
import {
  Expense,
  type ExpenseBillKind,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';

export type MonthlyExpenses = {
  apartmentId: string;
  payable: string;
  utility: string;
  rents: {
    id: string;
    masterLeaseId: string;
    periodStart: string;
    billKind: ExpenseBillKind | null;
  }[];
};

/**
 * 逐寓复合外键保证明细、应付和合同同属一栋。一次取出排除项，避免逐笔关联拿房合同。
 * 金额按明细账期归集，租金去重另保留原账期在月外的更正原单。
 */
export async function operatingExpenses(
  manager: Pick<EntityManager, 'query'>,
  ids: string[],
  start: Date,
  end: Date,
  correctedIds: string[],
) {
  const rows = await manager.query<MonthlyExpenses[]>(
    `
    WITH excluded AS MATERIALIZED (
      SELECT "scopeId","expenseId" FROM ledger_expense_exclusions WHERE "scopeId"=ANY($1::uuid[])
      UNION
      SELECT m."apartmentId",e.id FROM (${reportContractsSql}) m JOIN expenses e ON e."masterLeaseId"=m.id
      WHERE m."apartmentId"=ANY($1) AND m."deletedAt" IS NOT NULL
    ), deductions AS (
      SELECT x."scopeId",SUM(i.items) AS items,SUM(i.payable) AS payable,SUM(i.utility) AS utility
      FROM excluded x CROSS JOIN LATERAL (
        SELECT count(*) AS items,SUM(amount) AS payable,SUM(amount) FILTER (WHERE category='UTILITY') AS utility
        FROM expense_items WHERE "expenseId"=x."expenseId" AND "periodStart">=$2 AND "periodStart"<$3 AND "deletedAt" IS NULL
      ) i GROUP BY 1
    ), totals AS (
      SELECT t."scopeId" AS "apartmentId", t.payable-COALESCE(d.payable,0) AS payable,
        t.utility-COALESCE(d.utility,0) AS utility
      FROM ledger_expense_months t LEFT JOIN deductions d USING ("scopeId")
      WHERE t."scopeId"=ANY($1) AND t.month=$2 AND t.items>COALESCE(d.items,0)
    ), rents AS (
      SELECT m."apartmentId", jsonb_agg(jsonb_build_object('id',e.id,'masterLeaseId',m.id,
        'billKind',e."billKind",'periodStart',e."periodStart")) AS rents
      FROM expenses e JOIN (${reportContractsSql}) m ON m.id=e."masterLeaseId"
      WHERE e."scopeId"=ANY($1) AND m."apartmentId"=ANY($1) AND m."deletedAt" IS NULL AND e."deletedAt" IS NULL
        AND e.status<>'VOID' AND e.source='CONTRACT' AND e."adjustsExpenseId" IS NULL
        AND ((e."billKind"='RENT' AND e."periodStart">=$2 AND e."periodStart"<$3) OR e.id=ANY($4::uuid[]))
      GROUP BY 1
    )
    SELECT "apartmentId",COALESCE(payable,0) AS payable,COALESCE(utility,0) AS utility,
      COALESCE(rents.rents,'[]'::jsonb) AS rents
    FROM totals FULL JOIN rents USING ("apartmentId")`,
    [ids, dateKeyOf(start), dateKeyOf(end), correctedIds],
  );
  return new Map(rows.map((row) => [row.apartmentId, row]));
}

/** 到期进度按日历月，实付按上海月。只扣押金，已作废原单的实际收付和冲正仍保留。 */
export const monthlyExpenseProgressSql = `
  SELECT a."scopeId" AS "apartmentId",t.due AS "billPayable",t.settled AS "billPaid",
    COALESCE(t.cash,0)-COALESCE((
      SELECT SUM(p.amount) FROM expenses e CROSS JOIN LATERAL (
        SELECT SUM(d.amount) AS amount FROM disbursements d
        WHERE d."expenseId"=e.id AND d."paidAt">=$2 AND d."paidAt"<$3
      ) p WHERE e."scopeId"=a."scopeId" AND e.source='DEPOSIT'
    ),0) AS disbursed
  -- 押金与经营冲正相抵时可能没有汇总行，仍须扣除押金。
  FROM unnest($1::uuid[]) a("scopeId")
  LEFT JOIN ledger_expense_months t ON t."scopeId"=a."scopeId" AND t.month=$4`;

export function expensesForExport(
  manager: EntityManager,
  ids: string[],
  apartments: string[],
) {
  return manager.find(Expense, {
    where: [
      {
        masterLeaseId: In(ids),
        status: In([ExpenseStatus.UNPAID, ExpenseStatus.PAID]),
      },
      {
        apartmentId: In(apartments),
        masterLeaseId: IsNull(),
        source: ExpenseSource.MANUAL,
        status: In([ExpenseStatus.UNPAID, ExpenseStatus.PAID]),
      },
    ],
    relations: { items: true },
    order: { id: 'ASC' },
  });
}

const expenseSubject = `COALESCE(NULLIF(e."expenseCategory",''),CASE WHEN e."billKind"='UTILITY' THEN '水电应付' ELSE '房东租金' END)`;

export const operatingDisbursementsSql = ` SELECT d."scopeId",d."paidAt",false,d.amount,d.id,d."expenseId",'expense','disbursement',${expenseSubject}
 FROM disbursements d LEFT JOIN expenses e ON e.id=d."expenseId" AND e."scopeId"=d."scopeId"
 WHERE e.source IS DISTINCT FROM 'DEPOSIT'`;

export const dueExpensesSql = `
 SELECT e."scopeId" AS "apartmentId",e.id,e."dueDate" AS day,e."totalAmount"-e."settlementOffsetAmount" AS due, e."paidAmount",${expenseSubject} AS subject
 FROM expenses e
        WHERE e."scopeId"=ANY($1) AND e.source <> 'DEPOSIT'
          AND e."deletedAt" IS NULL AND e.status <> 'VOID' AND e."totalAmount">0 AND e."dueDate">=$4 AND e."dueDate"<$5
`;

export const disbursementFlowsSql = `
 SELECT d.id,'expense',d."expenseId",d."paidAt",-d.amount,
 CASE WHEN d."reversalOfId" IS NOT NULL THEN '付款冲正' WHEN d.amount<0 THEN '追回' ELSE '付款' END,
 d.method::text,concat_ws(' · ',e."expenseCategory",e.payee),d.note,d."reversalOfId"
 FROM disbursements d JOIN expenses e ON e.id=d."expenseId"`;

export const accruedCostsSql = `SELECT i."periodStart"::text AS day,'账期应付' category,i.amount::float8 amount,e.id "sourceId",'expense' "sourceType" FROM expense_items i JOIN expenses e ON e.id=i."expenseId" AND e."scopeId"=i."scopeId"
WHERE i."scopeId"=$1 AND i."periodStart">=$2 AND i."periodStart"<$3 AND i."deletedAt" IS NULL
AND NOT EXISTS(SELECT FROM ledger_expense_exclusions x WHERE x."scopeId"=$1 AND x."expenseId"=e.id)
AND NOT EXISTS(SELECT FROM (${reportContractsSql}) m WHERE m.id=e."masterLeaseId" AND m."deletedAt" IS NOT NULL)
ORDER BY i."periodStart",i.id`;
