import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInitialBillSource1795400019000 implements MigrationInterface {
  name = 'AddInitialBillSource1795400019000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."bills_source_enum" ADD VALUE IF NOT EXISTS 'INITIAL'`,
    );
  }

  /** 保留枚举扩展。 */
  async down(): Promise<void> {}
}
