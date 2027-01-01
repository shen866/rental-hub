import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 只开放未解决任务的排查编号与预定义分类，不暴露历史错误文本和业务对象。 */
export class PlatformBillingFailures1797638400044 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE VIEW platform_billing_failures WITH (security_barrier=true) AS
 SELECT id,"scopeId" AS "apartmentId",side,"throughDate","createdAt",
 CASE error
   WHEN 'DB_CONNECTION_TIMEOUT' THEN 'DB_CONNECTION_TIMEOUT'
   WHEN '数据库连接超时，请稍后重试' THEN 'DB_CONNECTION_TIMEOUT'
   WHEN '出账数据校验失败，请核对合同和费用设置后重试' THEN 'VALIDATION_FAILED'
   WHEN '任务未完成，可安全重试' THEN 'INCOMPLETE'
   ELSE 'UNCLASSIFIED'
 END AS diagnosis
 FROM billing_attempts WHERE "resolvedAt" IS NULL;`);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP VIEW platform_billing_failures');
  }
}
