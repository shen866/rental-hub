import type { MigrationInterface, QueryRunner } from 'typeorm';
export class AdditionalRoles1796083200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      "UPDATE roles SET permissions=array_replace(permissions,'lease:correct','contract_photo:delete') WHERE 'lease:correct'=ANY(permissions)",
    );
    await runner.query(
      'CREATE TABLE user_additional_roles ("userId" uuid REFERENCES users(id) ON DELETE CASCADE, "roleId" uuid REFERENCES roles(id) ON DELETE RESTRICT, PRIMARY KEY ("userId","roleId"))',
    );
  }
  async down(runner: QueryRunner) {
    await runner.query(
      "UPDATE roles SET permissions=array_replace(permissions,'contract_photo:delete','lease:correct') WHERE 'contract_photo:delete'=ANY(permissions)",
    );
    await runner.query('DROP TABLE user_additional_roles');
  }
}
