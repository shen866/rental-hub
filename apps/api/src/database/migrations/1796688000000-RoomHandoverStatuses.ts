import type { MigrationInterface, QueryRunner } from 'typeorm';

/** PostgreSQL 新增的枚举值须提交后才能用于回填。 */
export class RoomHandoverStatuses1796688000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      "ALTER TYPE rooms_status_enum ADD VALUE IF NOT EXISTS 'PENDING_MOVE_IN'",
    );
    await runner.query(
      "ALTER TYPE rooms_status_enum ADD VALUE IF NOT EXISTS 'PENDING_MOVE_OUT'",
    );
  }

  async down() {
    // 保留兼容的枚举值，避免重建类型并锁住整张房间表。
  }
}
