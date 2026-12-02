import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingCheckInDate1796256000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE bookings ALTER COLUMN "checkInAt" TYPE date
      USING ("checkInAt" AT TIME ZONE 'Asia/Shanghai')::date`);
    await runner.query(
      'ALTER TABLE bookings RENAME COLUMN "checkInAt" TO "checkInDate"',
    );
  }

  async down(runner: QueryRunner) {
    await runner.query(`ALTER TABLE bookings ALTER COLUMN "checkInDate" TYPE timestamptz
      USING (("checkInDate" + 1)::timestamp AT TIME ZONE 'Asia/Shanghai')`);
    await runner.query(
      'ALTER TABLE bookings RENAME COLUMN "checkInDate" TO "checkInAt"',
    );
  }
}
