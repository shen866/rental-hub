import { MigrationInterface, QueryRunner } from 'typeorm';

/** 扩展枚举；新值在下一迁移的独立事务中使用。 */
export class AddContractDrivenApartmentStates1795400006000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."apartments_status_enum" ADD VALUE IF NOT EXISTS 'OPERATING'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."apartments_status_enum" ADD VALUE IF NOT EXISTS 'EXPIRED'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."rooms_status_enum" ADD VALUE IF NOT EXISTS 'PENDING_START'`,
    );
  }

  /** PostgreSQL 枚举扩展保留，避免回滚删除历史枚举值。 */
  async down(): Promise<void> {}
}
