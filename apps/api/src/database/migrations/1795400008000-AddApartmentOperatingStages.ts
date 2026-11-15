import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddApartmentOperatingStages1795400008000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE apartments_status_enum ADD VALUE IF NOT EXISTS 'PREPARING'`,
    );
    await queryRunner.query(
      `ALTER TYPE apartments_status_enum ADD VALUE IF NOT EXISTS 'PENDING'`,
    );
    await queryRunner.query(
      `ALTER TYPE apartments_status_enum ADD VALUE IF NOT EXISTS 'CLOSED'`,
    );
  }
  /** 保留枚举扩展。 */
  async down(): Promise<void> {}
}
