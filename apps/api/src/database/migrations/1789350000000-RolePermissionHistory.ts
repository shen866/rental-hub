import { MigrationInterface, QueryRunner } from 'typeorm';
export class RolePermissionHistory1789350000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TABLE "role_permission_history" (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "roleId" uuid NOT NULL, "operatorId" uuid, "before" text[] NOT NULL, "after" text[] NOT NULL, reason varchar NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now())`,
    );
  }
  down(): Promise<void> {
    return Promise.reject(new Error('权限修改历史需保留'));
  }
}
