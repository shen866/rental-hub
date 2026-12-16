import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ApartmentPaymentReferences1797638400012 implements MigrationInterface {
  /** 已隔离库修正三条错误外键。冲正人属于账号，账单退付关联退款义务。待转换库由归属转换创建约束。 */
  async up(runner: QueryRunner) {
    await runner.query(`DO $$ BEGIN
      IF EXISTS (SELECT FROM system_state WHERE "scopeVersion"=1) THEN
        ALTER TABLE payments DROP CONSTRAINT IF EXISTS "payments_scopeId_reversedById_fkey",
          DROP CONSTRAINT IF EXISTS "payments_scopeId_refundId_fkey";
        ALTER TABLE disbursements DROP CONSTRAINT IF EXISTS "disbursements_scopeId_reversedById_fkey";
        ALTER TABLE bill_refunds ADD UNIQUE ("scopeId",id);
        ALTER TABLE payments ADD FOREIGN KEY ("scopeId","refundId") REFERENCES bill_refunds("scopeId",id) DEFERRABLE INITIALLY DEFERRED;
      END IF;
    END $$`);
  }
  down(): Promise<void> {
    return Promise.reject(new Error('冲正经办人不可回退为流水编号'));
  }
}
