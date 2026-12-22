import type { MigrationInterface, QueryRunner } from 'typeorm';
export class RoomReservation1797638400023 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE bookings ADD COLUMN "withoutDeposit" boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT "CHK_booking_without_deposit" CHECK (NOT "withoutDeposit" OR ("depositAmount" IS NULL AND "roomId" IS NOT NULL AND "checkInDate" IS NOT NULL))`);
  }
  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE bookings DROP COLUMN "withoutDeposit"');
  }
}
