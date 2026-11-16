import { MigrationInterface, QueryRunner } from 'typeorm';

export class RetireLegacyRoomStatuses1795400020000 implements MigrationInterface {
  /** 按租约和公寓恢复房态，保留旧枚举值供应用回滚。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      WITH normalized AS (
        SELECT
          room.id,
          CASE
            WHEN lease.status = 'PENDING_PAYMENT' THEN 'RESERVED'
            WHEN lease.id IS NOT NULL THEN 'OCCUPIED'
            WHEN apartment.status = 'CLOSED' THEN 'EXITED'
            WHEN apartment.status = 'PREPARING' THEN 'PENDING_START'
            ELSE 'VACANT'
          END::rooms_status_enum AS status,
          CASE WHEN lease.status = 'PENDING_PAYMENT' THEN lease."reservedUntil" END AS "reservedUntil"
        FROM rooms AS room
        JOIN apartments AS apartment ON apartment.id = room."apartmentId"
        LEFT JOIN leases AS lease
          ON lease."roomId" = room.id
          AND lease.status IN ('PENDING_PAYMENT', 'ACTIVE', 'RENEWING', 'EXPIRED', 'TERMINATING')
          AND lease."deletedAt" IS NULL
        WHERE room.status IN ('PREPARING', 'RENOVATING')
      )
      UPDATE rooms AS room
      SET status = normalized.status,
          "vacantSince" = CASE WHEN normalized.status = 'VACANT' THEN room."vacantSince" END,
          "reservedUntil" = normalized."reservedUntil"
      FROM normalized
      WHERE room.id = normalized.id
    `);
  }

  /** 回填后的房态在旧版本中同样有效。 */
  async down(): Promise<void> {}
}
