/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { MigrationInterface, QueryRunner } from 'typeorm';

/** 系统初始化状态（单行表，key='default'） */
export class CreateSystemState1788070607752 implements MigrationInterface {
  name = 'CreateSystemState1788070607752';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "system_state" (
        "key" varchar(50) PRIMARY KEY,
        "initialized" boolean NOT NULL DEFAULT false,
        "organizationName" varchar(100),
        "initializedAt" timestamptz,
        "initializedBy" uuid,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )`,
    );
    await queryRunner.query(
      `INSERT INTO "system_state" ("key") VALUES ('default')`,
    );

    // 存量库兼容：已有用户直接标记为已初始化
    const users = await queryRunner.query(
      `SELECT id FROM users ORDER BY "createdAt" ASC LIMIT 1`,
    );
    if (users.length > 0) {
      await queryRunner.query(
        `UPDATE "system_state"
         SET "initialized" = true, "initializedAt" = now(), "initializedBy" = $1
         WHERE "key" = 'default'`,
        [users[0].id],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "system_state"`);
  }
}
