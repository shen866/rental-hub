import { MigrationInterface, QueryRunner } from 'typeorm';

/** 换房意向仅关联旧约和目标房间，既有结算与交接记录继续沿用原日期。 */
export class LeaseTransferPlan1797292800000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`ALTER TABLE leases
      ADD COLUMN "plannedTransferDate" date,
      ADD COLUMN "plannedTransferRoomId" uuid CONSTRAINT fk_lease_planned_transfer_room REFERENCES rooms(id),
      ADD CONSTRAINT chk_lease_transfer_plan CHECK (("plannedTransferDate" IS NULL) = ("plannedTransferRoomId" IS NULL))`);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(
      `ALTER TABLE leases DROP COLUMN "plannedTransferRoomId", DROP COLUMN "plannedTransferDate"`,
    );
  }
}
