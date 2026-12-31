import type { MigrationInterface, QueryRunner } from 'typeorm';
export class AssistantPolicy1797638400039 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE ai_assistant_policy (
      id integer PRIMARY KEY CHECK(id=1), enabled boolean NOT NULL,
      model_id integer REFERENCES import_model_settings(id) ON UPDATE CASCADE,
      timeout_seconds integer NOT NULL CHECK(timeout_seconds BETWEEN 2 AND 60),
      max_calls integer NOT NULL CHECK(max_calls BETWEEN 1 AND 3))`);
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE ai_assistant_policy');
  }
}
