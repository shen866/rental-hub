import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 收付款流水冲正支持：给 payments / disbursements 增加自引用「原流水 id」与冲正留痕字段。
 *
 * - reversalOfId：本笔红冲的是哪一笔原流水（唯一索引，同一笔原流水只能被冲正一次）；
 * - reversedAt / reversedById：原流水上的冲正留痕（时间 + 经办人），使原流水自身可自证已冲正；
 * - 至此流水成为只增不改的台账事实：账单/应付删除前断言无流水，不再物理删除流水。
 *
 * 说明：历史数据中可能存在「部分收款后被作废」的账单（paidAmount > 0 且已置 VOID），
 * 本迁移不做自动改写（冲正属于业务判断，金额与原因需人工确认），
 * 由修复后的「先冲正、再作废/删除」流程逐笔纠正。
 */
export class AddFlowReversal1789100000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payments" ADD "reversalOfId" uuid`);
    await queryRunner.query(
      `ALTER TABLE "payments" ADD "reversedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(`ALTER TABLE "payments" ADD "reversedById" uuid`);
    await queryRunner.query(
      `ALTER TABLE "disbursements" ADD "reversalOfId" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "disbursements" ADD "reversedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "disbursements" ADD "reversedById" uuid`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_payments_reversal_of" ON "payments"  ("reversalOfId") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_disbursements_reversal_of" ON "disbursements"  ("reversalOfId") `,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "FK_a7ed00ace2d9d7f01ab62c4dfd5" FOREIGN KEY ("reversalOfId") REFERENCES "payments"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "disbursements" ADD CONSTRAINT "FK_76b5d819968b7f0f819ff5a6f50" FOREIGN KEY ("reversalOfId") REFERENCES "disbursements"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "disbursements" DROP CONSTRAINT "FK_76b5d819968b7f0f819ff5a6f50"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_a7ed00ace2d9d7f01ab62c4dfd5"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."uq_disbursements_reversal_of"`,
    );
    await queryRunner.query(`DROP INDEX "public"."uq_payments_reversal_of"`);
    await queryRunner.query(
      `ALTER TABLE "disbursements" DROP COLUMN "reversedById"`,
    );
    await queryRunner.query(
      `ALTER TABLE "disbursements" DROP COLUMN "reversedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "disbursements" DROP COLUMN "reversalOfId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN "reversedById"`,
    );
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "reversedAt"`);
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN "reversalOfId"`,
    );
  }
}
