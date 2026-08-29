/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import * as bcrypt from 'bcryptjs';
import { MigrationInterface, QueryRunner } from 'typeorm';

const ADMIN_USERNAME = '管理员';
const BCRYPT_SALT_ROUNDS = 10;

function getInitialPhone(): string {
  return process.env.INITIAL_ADMIN_PHONE ?? (() => { throw new Error("INITIAL_ADMIN_PHONE is required"); })();
}

function getInitialPassword(): string {
  return process.env.INITIAL_ADMIN_PASSWORD ?? (() => { throw new Error("INITIAL_ADMIN_PASSWORD is required"); })();
}

export class SeedInitialAdmin1787998763267 implements MigrationInterface {
  name = 'SeedInitialAdmin1787998763267';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const existingOwnerRole = await queryRunner.query(
      `SELECT id FROM roles WHERE code = 'owner' LIMIT 1`,
    );

    let ownerRoleId: string;
    if (existingOwnerRole.length > 0) {
      ownerRoleId = existingOwnerRole[0].id;
    } else {
      const result = await queryRunner.query(
        `INSERT INTO roles (code, name, description, permissions, system)
         VALUES ('owner', '所有者', '全部系统权限', $1, true)
         RETURNING id`,
        [['*']],
      );
      ownerRoleId = result[0].id;
    }

    const existingAdmin = await queryRunner.query(
      `SELECT id FROM users WHERE phone = $1 LIMIT 1`,
      [getInitialPhone()],
    );
    if (existingAdmin.length > 0) {
      return;
    }

    const passwordHash = await bcrypt.hash(
      getInitialPassword(),
      BCRYPT_SALT_ROUNDS,
    );
    await queryRunner.query(
      `INSERT INTO users (phone, username, "passwordHash", "roleId")
       VALUES ($1, $2, $3, $4)`,
      [getInitialPhone(), ADMIN_USERNAME, passwordHash, ownerRoleId],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM users WHERE phone = $1`, [
      getInitialPhone(),
    ]);
  }
}
