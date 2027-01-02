export const expenseEvidenceSql = `SELECT e."sourceWorkOrderId",e."billKind",e.source,e."periodStart"::text AS day,e."dueDate"::text due,e."totalAmount" total,e."paidAmount" paid,e."settlementOffsetAmount" offset_amount,e.status,
 to_char(d."paidAt" AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') payment_day,d.amount FROM expenses e LEFT JOIN disbursements d ON d."expenseId"=e.id AND d."scopeId"=e."scopeId" WHERE e."scopeId"=$1 AND e.id=$2 AND e."deletedAt" IS NULL ORDER BY d."paidAt",d.id`;

export const repairExpensesSql = `SELECT id,"sourceWorkOrderId" FROM expenses WHERE "scopeId"=$1 AND "sourceWorkOrderId" IS NOT NULL AND "deletedAt" IS NULL AND status<>'VOID'`;
