import { MigrationInterface, QueryRunner } from 'typeorm';

export class ActivateSignedLeases1795400011000 implements MigrationInterface {
  /** 已签合同与付款状态分离；原房续约继续占用同一单元。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS uq_leases_room_active`);
    await queryRunner.query(
      `UPDATE leases SET status = 'ACTIVE', "reservedUntil" = NULL WHERE status = 'PENDING_PAYMENT'`,
    );
    await queryRunner.query(`UPDATE leases SET status = 'RENEWING', "originalEndDate" = COALESCE("originalEndDate", "endDate"), "endDate" = NULL, "autoRenewedAt" = COALESCE("autoRenewedAt", CURRENT_TIMESTAMP)
      WHERE status = 'ACTIVE' AND ("endDate" IS NULL OR ("autoRenew" = true AND "endDate" < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date))
      AND ("importHandover" IS NULL OR "importHandover" @> '{"managementStatus":"MANAGED"}'::jsonb)`);
    await queryRunner.query(
      `UPDATE leases SET status = 'EXPIRED' WHERE status = 'ACTIVE' AND "autoRenew" = false AND "endDate" < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date`,
    );
    await queryRunner.query(
      `UPDATE rooms SET status = 'OCCUPIED', "reservedUntil" = NULL, "vacantSince" = NULL WHERE status = 'RESERVED' AND EXISTS (SELECT 1 FROM leases l WHERE l."roomId"::text = rooms.id::text AND l.status IN ('ACTIVE', 'RENEWING', 'EXPIRED', 'TERMINATING'))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX uq_leases_room_active ON leases ("roomId") WHERE status IN ('PENDING_PAYMENT','ACTIVE','RENEWING','EXPIRED','TERMINATING')`,
    );
  }
  /** 保留合同与收款历史。 */
  async down(): Promise<void> {}
}
