import { MigrationInterface, QueryRunner } from 'typeorm';

export class NormalizeRoomRentalState1795400012000 implements MigrationInterface {
  /** 清除旧的人工维护房态，维护限制由装修工程独立提供。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE rooms r SET status = 'VACANT', "vacantSince" = COALESCE(r."vacantSince", CURRENT_TIMESTAMP)
      FROM apartments a WHERE r."apartmentId"::text = a.id::text AND a.status = 'OPERATING'
      AND r.status IN ('PREPARING','RENOVATING','PENDING_START','EXITED')
      AND NOT EXISTS (SELECT 1 FROM leases l WHERE l."roomId"::text = r.id::text AND l.status IN ('ACTIVE','RENEWING','EXPIRED','TERMINATING'))`);
  }
  /** 保留出租与维修历史。 */
  async down(): Promise<void> {}
}
