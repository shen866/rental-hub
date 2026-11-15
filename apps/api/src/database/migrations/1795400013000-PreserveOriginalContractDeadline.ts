import { MigrationInterface, QueryRunner } from 'typeorm';

export class PreserveOriginalContractDeadline1795400013000 implements MigrationInterface {
  /** 原始期限与当前约定期限分离，退房结算永久保存责任判断依据。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE leases ADD COLUMN "signedEndDate" date`,
    );
    await queryRunner.query(`UPDATE leases l SET "signedEndDate" = COALESCE(
      (SELECT (a."before"->>'endDate')::date FROM lease_amendments a WHERE a."leaseId"::text = l.id::text AND a."before"->>'endDate' IS NOT NULL ORDER BY a."createdAt" ASC, a.id ASC LIMIT 1),
      l."originalEndDate", l."endDate")`);
    await queryRunner.query(
      `ALTER TABLE settlements ADD COLUMN "signedEndDate" date`,
    );
    await queryRunner.query(
      `ALTER TABLE settlements ADD COLUMN "liabilityEndDate" date`,
    );
    await queryRunner.query(
      `UPDATE settlements s SET "signedEndDate" = l."signedEndDate" FROM leases l WHERE s."leaseId"::text = l.id::text`,
    );
  }
  /** 保留原约期限和结算审计数据。 */
  async down(): Promise<void> {}
}
