import { MigrationInterface, QueryRunner } from 'typeorm';

/** 独立部署没有多组织隔离；organizationId 从未写入，统一移除。 */
const TABLES = [
  'apartments',
  'rooms',
  'landlords',
  'tenants',
  'master_leases',
  'leases',
  'bills',
  'payments',
  'expenses',
  'deposits',
  'landlord_deposits',
  'work_orders',
];

export class DropOrganizationIdColumns1795400000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP COLUMN IF EXISTS "organizationId"`,
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "organizationId" uuid`,
      );
    }
  }
}
