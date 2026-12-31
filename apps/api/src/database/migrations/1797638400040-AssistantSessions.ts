import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AssistantSessions1797638400040 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      CREATE TABLE assistant_sessions (
        account_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id uuid NOT NULL,
        scope_key text NOT NULL,
        title varchar(120) NOT NULL,
        revision integer NOT NULL DEFAULT 0 CHECK(revision >= 0),
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(account_id,id)
      );
      CREATE INDEX assistant_sessions_recent ON assistant_sessions(account_id,scope_key,updated_at DESC,id);
      CREATE TABLE assistant_turns (
        account_id uuid NOT NULL,
        session_id uuid NOT NULL,
        ordinal integer NOT NULL CHECK(ordinal > 0),
        request_id uuid NOT NULL,
        question varchar(120) NOT NULL,
        apartment_id uuid,
        answer jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(account_id,session_id,ordinal),
        UNIQUE(account_id,session_id,request_id),
        FOREIGN KEY(account_id,session_id) REFERENCES assistant_sessions(account_id,id) ON DELETE CASCADE
      );
    `);
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE assistant_turns, assistant_sessions');
  }
}
