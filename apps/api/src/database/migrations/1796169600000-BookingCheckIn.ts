import { MigrationInterface, QueryRunner } from 'typeorm';

export class BookingCheckIn1796169600000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`ALTER TABLE bookings
      ADD COLUMN "roomId" uuid REFERENCES rooms(id) ON DELETE SET NULL,
      ADD COLUMN "roomLabel" text,
      ADD COLUMN "checkInAt" timestamptz`);
    await queryRunner.query(`CREATE INDEX "IDX_bookings_open_check_in" ON bookings ("checkInAt")
      WHERE "closedAt" IS NULL AND "checkInAt" IS NOT NULL`);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(
      'ALTER TABLE bookings DROP COLUMN "checkInAt", DROP COLUMN "roomLabel", DROP COLUMN "roomId"',
    );
  }
}
