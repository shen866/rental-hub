import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CheckoutReadingOrigin1797638400042 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      'ALTER TABLE meter_readings ADD COLUMN "finalCheckoutId" uuid',
    );
  }

  async down(q: QueryRunner) {
    await q.query('ALTER TABLE meter_readings DROP COLUMN "finalCheckoutId"');
  }
}
