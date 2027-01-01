import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 跨公寓运维只开放失败事件的诊断摘要，重放仍须绑定单栋公寓。 */
export class PlatformFailedEvents1797638400043 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE VIEW platform_failed_events WITH (security_barrier=true) AS
      SELECT id,"scopeId" AS "apartmentId","eventType",attempts,"lastError","createdAt"
      FROM outbox_events WHERE status='FAILED'`);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP VIEW platform_failed_events');
  }
}
