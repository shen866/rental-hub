import type { MigrationInterface, QueryRunner } from 'typeorm';

/** PostgreSQL 须先提交新枚举值，再用它们回填合同和建立排他索引。 */
export class TransferContractStatuses1797120000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    for (const status of [
      'PENDING_START',
      'TRANSFER_OUT',
      'TRANSFER_OUT_EARLY',
    ]) {
      await runner.query(
        `ALTER TYPE leases_status_enum ADD VALUE IF NOT EXISTS '${status}'`,
      );
    }
  }
  async down() {
    // PostgreSQL 不支持移除单个枚举值。
  }
}
