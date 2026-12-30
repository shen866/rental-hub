import type { MigrationInterface, QueryRunner } from 'typeorm';
/** 旧角色保持启用，仅空角色可停用。 */
export class PlatformRoleStatus1797638400030 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE platform_roles ADD COLUMN enabled boolean NOT NULL DEFAULT true',
    );
  }
  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE platform_roles DROP COLUMN enabled');
  }
}
