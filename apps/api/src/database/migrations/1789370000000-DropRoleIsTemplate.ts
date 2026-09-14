import { MigrationInterface, QueryRunner } from 'typeorm';

/** 退役 roles.isTemplate：分工模板功能早已移除，实体与业务代码均无消费者（预置角色由 system 标记） */
export class DropRoleIsTemplate1789370000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roles" DROP COLUMN IF EXISTS "isTemplate"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roles" ADD COLUMN IF NOT EXISTS "isTemplate" boolean NOT NULL DEFAULT false`,
    );
  }
}
