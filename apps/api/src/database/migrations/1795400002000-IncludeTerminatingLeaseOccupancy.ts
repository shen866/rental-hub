import { MigrationInterface, QueryRunner } from 'typeorm';

/** 退租完成前房间仍被占用，数据库排他索引必须覆盖 TERMINATING。 */
export class IncludeTerminatingLeaseOccupancy1795400002000 implements MigrationInterface {
  name = 'IncludeTerminatingLeaseOccupancy1795400002000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_leases_room_active"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_leases_room_active" ON "leases" ("roomId")
       WHERE status IN ('PENDING_PAYMENT', 'ACTIVE', 'EXPIRED', 'TERMINATING')`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_leases_room_active"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_leases_room_active" ON "leases" ("roomId")
       WHERE status IN ('PENDING_PAYMENT', 'ACTIVE', 'EXPIRED')`,
    );
  }
}
