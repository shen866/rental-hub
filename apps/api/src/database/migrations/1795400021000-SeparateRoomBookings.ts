import { MigrationInterface, QueryRunner } from 'typeorm';

export class SeparateRoomBookings1795400021000 implements MigrationInterface {
  /** 旧预订只保留历史备注，已有租约的房间按实际占用回填。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS bookings (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "contactName" varchar(100),
        phone varchar(40),
        note text,
        "closedAt" timestamptz,
        "createdAt" timestamp NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      WITH former_reservations AS (
        SELECT
          room.id,
          room."roomNo",
          room."reservedUntil",
          room."deletedAt",
          apartment.name AS "apartmentName",
          CASE
            WHEN EXISTS (
              SELECT 1 FROM leases AS lease
              WHERE lease."roomId" = room.id
                AND lease."deletedAt" IS NULL
                AND lease.status IN ('PENDING_PAYMENT', 'ACTIVE', 'RENEWING', 'EXPIRED', 'TERMINATING')
            ) THEN 'OCCUPIED'
            WHEN apartment.status = 'CLOSED' THEN 'EXITED'
            WHEN apartment.status = 'PREPARING' THEN 'PENDING_START'
            ELSE 'VACANT'
          END::rooms_status_enum AS status
        FROM rooms AS room
        JOIN apartments AS apartment ON apartment.id = room."apartmentId"
        WHERE room.status = 'RESERVED'
      ), saved_bookings AS (
        INSERT INTO bookings (note, "closedAt")
        SELECT
          concat('旧房态迁移：', "apartmentName", ' · ', "roomNo",
            CASE WHEN "reservedUntil" IS NOT NULL
              THEN concat(' · 原预订截止 ', to_char("reservedUntil" AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI'))
            END),
          CASE WHEN "reservedUntil" <= now() THEN "reservedUntil" END
        FROM former_reservations
        WHERE status <> 'OCCUPIED' AND "deletedAt" IS NULL
      )
      UPDATE rooms AS room
      SET status = former.status,
          "vacantSince" = CASE WHEN former.status = 'VACANT' THEN room."vacantSince" END,
          "reservedUntil" = NULL
      FROM former_reservations AS former
      WHERE room.id = former.id
    `);
  }

  /** 回滚应用时保留预订记录，已回填的房态仍兼容旧应用。 */
  async down(): Promise<void> {}
}
