import { MigrationInterface, QueryRunner } from 'typeorm';

/** 租约表新增备注列（历史数据导入的「备注」落库） */
export class AddLeaseNote1788231834000 implements MigrationInterface {
  name = 'AddLeaseNote1788231834000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "leases" ADD "note" varchar`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "leases" DROP COLUMN "note"`);
  }
}
