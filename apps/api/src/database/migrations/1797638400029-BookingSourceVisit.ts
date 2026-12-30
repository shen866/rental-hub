import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 保存请求原值，不依赖带看后续是否保留。历史预订不推断来源。 */
export class BookingSourceVisit1797638400029 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE bookings ADD COLUMN "sourceVisitId" uuid');
  }
  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE bookings DROP COLUMN "sourceVisitId"');
  }
}
