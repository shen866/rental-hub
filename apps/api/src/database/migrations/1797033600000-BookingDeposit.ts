import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingDeposit1797033600000 implements MigrationInterface {
  /** 旧预订保留原状；有定金时金额、方式、经办人和实收时间须完整。 */
  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE bookings
      ADD COLUMN "depositAmount" numeric(12,2),
      ADD COLUMN "depositMethod" payments_method_enum,
      ADD COLUMN "depositPaidAt" timestamptz,
      ADD COLUMN "recordedById" uuid REFERENCES users(id),
      ADD COLUMN "paymentId" uuid UNIQUE REFERENCES payments(id),
      ADD CONSTRAINT "CHK_bookings_receipt" CHECK (
        ("depositAmount" IS NULL AND "depositMethod" IS NULL AND "depositPaidAt" IS NULL AND "recordedById" IS NULL AND "paymentId" IS NULL)
        OR ("depositAmount" IS NOT NULL AND "depositAmount" > 0 AND "depositMethod" IS NOT NULL AND "depositPaidAt" IS NOT NULL
          AND "recordedById" IS NOT NULL AND "roomId" IS NOT NULL AND "checkInDate" IS NOT NULL)
      )`);
    await runner.query(`CREATE INDEX "IDX_paid_open_bookings_room" ON bookings ("roomId", "checkInDate")
      WHERE "depositAmount" IS NOT NULL AND "closedAt" IS NULL`);
  }

  async down(runner: QueryRunner) {
    await runner.query(`ALTER TABLE bookings DROP COLUMN "paymentId", DROP COLUMN "recordedById",
      DROP COLUMN "depositPaidAt", DROP COLUMN "depositMethod", DROP COLUMN "depositAmount"`);
  }
}
