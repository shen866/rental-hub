import type { MigrationInterface, QueryRunner } from 'typeorm';
export class ImportModels1797638400004 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      'CREATE TABLE import_model_settings (id integer PRIMARY KEY CHECK (id = 1), options jsonb NOT NULL, sealed text)',
    );
    await q.query(
      'CREATE TABLE import_plan_templates (operator uuid NOT NULL, signature text NOT NULL, headers jsonb NOT NULL, mapping jsonb NOT NULL, PRIMARY KEY(operator,signature))',
    );
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE import_plan_templates');
    await q.query('DROP TABLE import_model_settings');
  }
}
