import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 将在管租约的合同网费接续为月费，历史合同费用快照和已开账单均保留。 */
export class NetworkServiceBilling1796601600000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE lease_charges ADD COLUMN "prepaidThrough" date',
    );
    await runner.query(`CREATE TEMP TABLE converted_network_fees ON COMMIT DROP AS
      SELECT l.id AS lease_id, l."startDate" AS start_date, array_agg(f.id) AS fee_ids,
        round(sum(f.amount) / CASE l."rentCycle" WHEN 'YEARLY' THEN 12 WHEN 'QUARTERLY' THEN 3 ELSE 1 END, 2) AS monthly_amount,
        greatest((l."importHandover"->>'rentFrom')::date - 1, (
          SELECT max(b."periodEnd") FROM bills b
          WHERE b."leaseId" = l.id AND b."deletedAt" IS NULL AND b.status <> 'VOID'
            AND b.source IN ('INITIAL', 'PERIODIC') AND b.category = 'FEE'
            AND (trim(b.name) IN ('网费','网络费','宽带费') OR b.name = ANY(array_agg(f.name)))
        )) AS covered_through
      FROM leases l JOIN lease_fees f ON f."leaseId" = l.id
      WHERE l."deletedAt" IS NULL AND f."deletedAt" IS NULL
        AND l.status IN ('ACTIVE','RENEWING','EXPIRED','PENDING_PAYMENT','DRAFT')
        AND (f.type = 'NETWORK' OR trim(f.name) IN ('网费','网络费','宽带费'))
      GROUP BY l.id`);
    // 已有同名服务时保留其月价、游标和停用约定，覆盖期内统一跳过重复出账。
    await runner.query(`UPDATE lease_charges c SET "prepaidThrough" = f.covered_through
      FROM converted_network_fees f WHERE c."leaseId" = f.lease_id
        AND trim(c.name) IN ('网费','网络费','宽带费')`);
    await runner.query(`INSERT INTO lease_charges ("leaseId", name, "monthlyAmount", "startDate", "prepaidThrough", "nextMonth")
      SELECT f.lease_id, '网费', f.monthly_amount, f.start_date, greatest(f.covered_through,
        (SELECT max((f.start_date + make_interval(months => c."nextMonth"))::date - 1)
          FROM lease_charges c WHERE c."leaseId" = f.lease_id AND c."nextMonth" > 0
            AND trim(c.name) IN ('网费','网络费','宽带费'))), 0
      FROM converted_network_fees f WHERE f.monthly_amount > 0 AND NOT EXISTS (
        SELECT 1 FROM lease_charges c WHERE c."leaseId" = f.lease_id
          AND trim(c.name) IN ('网费','网络费','宽带费')
          AND (c."stopDate" IS NULL OR c."stopDate" >= (now() AT TIME ZONE 'Asia/Shanghai')::date))`);
    await runner.query(`UPDATE lease_fees SET "deletedAt" = now()
      WHERE id IN (SELECT unnest(fee_ids) FROM converted_network_fees)`);
  }

  down(): Promise<void> {
    // 回退表结构不能还原上线后已停用、调价或拆月收取的网费。
    return Promise.reject(
      new Error('网费转换涉及历史账务，回退请恢复迁移前的数据库备份'),
    );
  }
}
