import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 修复退租结算遗留的待抄表周期账单：已终止租约的 PENDING 周期账单，其未确认水电条目
 * 对应的用量已由退租结算单的尾期水电（终表读数实算）兜底，留在待抄表既无法收敛，
 * 也可能被后续抄表重算重复计费。此处将未确认水电条目置 0 额确认（原因留痕），并按
 * PaymentsService.refreshBillTotals 同口径重算账单总额与状态，使账单脱离待抄表；
 * 租金等已确认条目未收的部分保持待收，不受影响。
 */
export class SupersedeTerminatedLeasePendingUtilities1795300000000 implements MigrationInterface {
  name = 'SupersedeTerminatedLeasePendingUtilities1795300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TEMP TABLE "checkout_superseded_bills" AS
      SELECT b.id
      FROM bills b
      JOIN leases l ON l.id = b."leaseId"
      WHERE b.source = 'PERIODIC'
        AND b.status = 'PENDING'
        AND b."deletedAt" IS NULL
        AND l.status IN ('TERMINATED', 'TERMINATED_EARLY')
    `);

    await queryRunner.query(`
      UPDATE bill_items i
      SET confirmation = 'CONFIRMED',
          "confirmationReason" = '退租结算并入尾期水电实算'
      FROM "checkout_superseded_bills" s
      WHERE i."billId" = s.id
        AND i.category = 'UTILITY'
        AND i.confirmation <> 'CONFIRMED'
        AND i."deletedAt" IS NULL
    `);

    // 与 refreshBillTotals 同口径重算（净已收沿用账单上已维护的 paidAmount）
    await queryRunner.query(`
      UPDATE bills b
      SET "totalAmount" = t.total,
          "confirmedAmount" = t.confirmed,
          status = CASE
            WHEN t.pending THEN 'PENDING'
            WHEN b."paidAmount" > t.total
              THEN CASE WHEN t.total < 0 THEN 'UNPAID' ELSE 'REFUND_PENDING' END
            WHEN b."paidAmount" = t.total THEN 'PAID'
            WHEN b."paidAmount" <> 0 THEN 'PARTIAL'
            ELSE 'UNPAID'
          END::"bills_status_enum"
      FROM (
        SELECT i."billId" AS bill_id,
          COALESCE(SUM(i.amount), 0) AS total,
          COALESCE(SUM(i.amount) FILTER (WHERE i.confirmation = 'CONFIRMED'), 0) AS confirmed,
          bool_or(i.confirmation <> 'CONFIRMED') AS pending
        FROM bill_items i
        JOIN "checkout_superseded_bills" s ON i."billId" = s.id
        WHERE i."deletedAt" IS NULL
        GROUP BY i."billId"
      ) t
      WHERE b.id = t.bill_id
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 原 INVALID_READING（读数倒退）统一回到 MISSING_READING，下次重算会自行判回异常
    await queryRunner.query(`
      CREATE TEMP TABLE "checkout_restored_bills" AS
      SELECT DISTINCT b.id
      FROM bills b
      JOIN leases l ON l.id = b."leaseId"
      JOIN bill_items i ON i."billId" = b.id
      WHERE b.source = 'PERIODIC'
        AND b."deletedAt" IS NULL
        AND l.status IN ('TERMINATED', 'TERMINATED_EARLY')
        AND i."confirmationReason" = '退租结算并入尾期水电实算'
        AND i."deletedAt" IS NULL
    `);

    await queryRunner.query(`
      UPDATE bill_items i
      SET confirmation = 'MISSING_READING',
          "confirmationReason" = NULL
      FROM "checkout_restored_bills" s
      WHERE i."billId" = s.id
        AND i."confirmationReason" = '退租结算并入尾期水电实算'
    `);

    await queryRunner.query(`
      UPDATE bills b
      SET "totalAmount" = t.total,
          "confirmedAmount" = t.confirmed,
          status = CASE
            WHEN t.pending THEN 'PENDING'
            WHEN b."paidAmount" > t.total
              THEN CASE WHEN t.total < 0 THEN 'UNPAID' ELSE 'REFUND_PENDING' END
            WHEN b."paidAmount" = t.total THEN 'PAID'
            WHEN b."paidAmount" <> 0 THEN 'PARTIAL'
            ELSE 'UNPAID'
          END::"bills_status_enum"
      FROM (
        SELECT i."billId" AS bill_id,
          COALESCE(SUM(i.amount), 0) AS total,
          COALESCE(SUM(i.amount) FILTER (WHERE i.confirmation = 'CONFIRMED'), 0) AS confirmed,
          bool_or(i.confirmation <> 'CONFIRMED') AS pending
        FROM bill_items i
        JOIN "checkout_restored_bills" s ON i."billId" = s.id
        WHERE i."deletedAt" IS NULL
        GROUP BY i."billId"
      ) t
      WHERE b.id = t.bill_id
    `);
  }
}
