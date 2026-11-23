import { MigrationInterface, QueryRunner } from 'typeorm';

/** 费用实例即账单；按本次重设计要求清空业务数据，不转换旧账。 */
export class FlattenReceivables1795400026000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // 保留账号、权限、费用字典及系统配置，业务档案由用户重新建立。
    const tables = (await runner.query(`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'
      AND tablename NOT IN ('migrations', 'users', 'roles', 'user_roles', 'role_permissions', 'permissions', 'system_state', 'fee_types')
    `)) as { tablename: string }[];
    if (tables.length) {
      const names = tables
        .map(({ tablename }) => `"${tablename.replaceAll('"', '""')}"`)
        .join(', ');
      await runner.query(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);
    }
    await runner.query(`
      DROP TABLE bill_items;
      ALTER TYPE bill_items_category_enum RENAME TO bills_category_enum;
      ALTER TYPE bill_items_confirmation_enum RENAME TO bills_confirmation_enum;
      ALTER TABLE bills
        ADD COLUMN category bills_category_enum NOT NULL,
        ADD COLUMN confirmation bills_confirmation_enum NOT NULL DEFAULT 'CONFIRMED',
        ADD COLUMN "confirmationReason" varchar,
        ADD COLUMN "billingPeriodStart" date NOT NULL,
        ADD COLUMN "periodEnd" date NOT NULL,
        ADD COLUMN "adjustmentCheckoutId" uuid,
        ADD COLUMN "adjustsBillId" uuid,
        ADD COLUMN "settlementOffsetAmount" numeric(12,2) NOT NULL DEFAULT 0,
        ALTER COLUMN name SET NOT NULL;
      CREATE UNIQUE INDEX "UQ_checkout_rent_adjustment" ON bills ("adjustmentCheckoutId", "adjustsBillId")
        WHERE "adjustmentCheckoutId" IS NOT NULL AND "deletedAt" IS NULL;
      CREATE UNIQUE INDEX uq_automatic_receivable ON bills ("leaseId", "billingPeriodStart", category, name)
        WHERE source IN ('INITIAL', 'PERIODIC') AND status != 'VOID' AND "deletedAt" IS NULL;
      ALTER TABLE payment_allocations ADD CONSTRAINT "FK_581329f3fb6afab9c7c45500b99"
        FOREIGN KEY ("billId") REFERENCES bills(id) ON DELETE NO ACTION ON UPDATE NO ACTION;
      ALTER TABLE deposits DROP COLUMN "itemId";
      ALTER TABLE checkouts DROP COLUMN "settlementBillId",
        ADD COLUMN "settlementBillIds" uuid[] NOT NULL DEFAULT '{}';
    `);
  }

  down(): Promise<void> {
    return Promise.reject(
      new Error('单层应收模型清空旧业务数据，回退须重新建库。'),
    );
  }
}
