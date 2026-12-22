import type { MigrationInterface, QueryRunner } from 'typeorm';
export class BookingChanges1797638400022 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE bookings ADD COLUMN revision integer NOT NULL DEFAULT 1,
 ADD COLUMN "refundedAt" timestamptz, ADD COLUMN "refundedById" uuid REFERENCES users(id),
 ADD CONSTRAINT "CHK_booking_refund" CHECK (("refundedAt" IS NULL AND "refundedById" IS NULL) OR
 ("refundedAt" IS NOT NULL AND "refundedById" IS NOT NULL AND "closedAt" IS NOT NULL AND "paymentId" IS NULL AND "depositAmount" IS NOT NULL))`);
  }
  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE bookings DROP CONSTRAINT "CHK_booking_refund",DROP COLUMN revision,DROP COLUMN "refundedAt",DROP COLUMN "refundedById"',
    );
  }
}
