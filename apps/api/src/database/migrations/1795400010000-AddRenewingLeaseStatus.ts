import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRenewingLeaseStatus1795400010000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE leases_status_enum ADD VALUE IF NOT EXISTS 'RENEWING'`,
    );
  }
  /** 保留枚举扩展。 */
  async down(): Promise<void> {}
}
