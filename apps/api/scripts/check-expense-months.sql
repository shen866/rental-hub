-- 在独立维护连接执行。返回差异行，不修改数据；空结果表示本次快照一致。
-- 原始月累计包含待剔除项，另比对排除清单；合同软删和押金实付在读取时扣除。
WITH raw AS (
  SELECT "scopeId", date_trunc('month',"periodStart"::timestamp)::date AS month,
    count(*) AS items, sum(amount) AS payable,
    sum(amount) FILTER (WHERE category='UTILITY') AS utility,
    0::numeric AS due, 0::numeric AS settled, 0::numeric AS cash
  FROM expense_items WHERE "deletedAt" IS NULL AND "scopeId" IS NOT NULL GROUP BY 1,2
  UNION ALL
  SELECT "scopeId", date_trunc('month',"dueDate"::timestamp)::date,0,0,0,
    sum("totalAmount"-"settlementOffsetAmount"),
    sum(least("totalAmount"-"settlementOffsetAmount","paidAmount")),0
  FROM expenses WHERE source<>'DEPOSIT' AND status<>'VOID' AND "deletedAt" IS NULL
    AND "totalAmount">0 AND "scopeId" IS NOT NULL GROUP BY 1,2
  UNION ALL
  SELECT "scopeId",date_trunc('month',"paidAt" AT TIME ZONE 'Asia/Shanghai')::date,0,0,0,0,0,sum(amount)
  FROM disbursements WHERE "scopeId" IS NOT NULL GROUP BY 1,2
), expected AS (
  SELECT "scopeId",month,sum(items) AS items,sum(payable) AS payable,coalesce(sum(utility),0) AS utility,
    sum(due) AS due,sum(settled) AS settled,sum(cash) AS cash
  FROM raw GROUP BY 1,2
), excluded AS (
  SELECT "scopeId",id AS "expenseId" FROM expenses WHERE "scopeId" IS NOT NULL
    AND (source NOT IN ('MANUAL','CONTRACT') OR status='VOID' OR "deletedAt" IS NOT NULL)
)
SELECT "scopeId",month,NULL::uuid AS "expenseId",to_jsonb(e) AS expected,to_jsonb(t) AS actual
FROM expected e FULL JOIN ledger_expense_months t USING ("scopeId",month)
WHERE (coalesce(e.items,0),coalesce(e.payable,0),coalesce(e.utility,0),coalesce(e.due,0),coalesce(e.settled,0),coalesce(e.cash,0))
   IS DISTINCT FROM
      (coalesce(t.items,0),coalesce(t.payable,0),coalesce(t.utility,0),coalesce(t.due,0),coalesce(t.settled,0),coalesce(t.cash,0))
UNION ALL
SELECT "scopeId",NULL::date,"expenseId",to_jsonb(e),to_jsonb(t)
FROM excluded e FULL JOIN ledger_expense_exclusions t USING ("scopeId","expenseId")
WHERE e."expenseId" IS NULL OR t."expenseId" IS NULL;
