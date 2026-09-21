import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 存量押金应付账单回填：独立押金账单上线后，直付入口下线，
 * 为生效中拿房合同尚未付清的押金补建押金应付账单（仅未付差额），
 * 已付部分不重复出账；结清/已处置押金不建。
 * 单列迁移以隔离 ADD VALUE 事务（同事务内不能使用新枚举值）。
 */
export class BackfillLandlordDepositExpenses1790000001000 implements MigrationInterface {
  name = 'BackfillLandlordDepositExpenses1790000001000';

  public async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `INSERT INTO expenses (id, "masterLeaseId", "billingDate", "dueDate", status, source, "totalAmount", "paidAmount")
       SELECT uuid_generate_v4(), d."masterLeaseId", m."startDate", m."startDate", 'UNPAID', 'DEPOSIT', d.amount - d."paidAmount", 0
       FROM landlord_deposits d
       JOIN master_leases m ON m.id = d."masterLeaseId"
       WHERE d.amount - d."paidAmount" > 0
         AND m.status IN ('ACTIVE', 'EXPIRED')
         AND NOT EXISTS (
           SELECT 1 FROM expenses e
           WHERE e."masterLeaseId" = d."masterLeaseId"
             AND e.source = 'DEPOSIT'
             AND e.status <> 'VOID'
         )`,
    );
    await runner.query(
      `INSERT INTO expense_items (id, "expenseId", category, name, amount, "periodStart", "periodEnd")
       SELECT uuid_generate_v4(), e.id, 'DEPOSIT', '付房东押金', e."totalAmount", m."startDate", m."endDate"
       FROM expenses e
       JOIN master_leases m ON m.id = e."masterLeaseId"
       WHERE e.source = 'DEPOSIT'
         AND e.status <> 'VOID'
         AND NOT EXISTS (
           SELECT 1 FROM expense_items i
           WHERE i."expenseId" = e.id AND i.category = 'DEPOSIT'
         )`,
    );
  }

  /** 资金/应付事实不在回滚时删除；仅允许在无押金账单时回退。 */
  public async down(runner: QueryRunner): Promise<void> {
    const rows = (await runner.query(
      `SELECT EXISTS(SELECT 1 FROM expenses WHERE source = 'DEPOSIT') AS present`,
    )) as Array<{ present: boolean }>;
    if (rows[0].present)
      throw new Error('已有押金应付账单事实，不能删除；请使用向前修复迁移');
  }
}
