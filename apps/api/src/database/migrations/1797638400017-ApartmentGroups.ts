import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ApartmentGroups1797638400017 implements MigrationInterface {
  /** 暂停访问保留分组，正式结束成员关系时同步移除并更新编辑版本。 */
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE apartment_groups (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name varchar(50) NOT NULL CHECK (name = btrim(name) AND name NOT IN ('','全部公寓')),
        "sortOrder" integer NOT NULL,
        version integer NOT NULL DEFAULT 1,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        UNIQUE ("userId",name)
      );
      CREATE TABLE apartment_group_items (
        "groupId" uuid NOT NULL REFERENCES apartment_groups(id) ON DELETE CASCADE,
        "apartmentId" uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
        "sortOrder" integer NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("groupId","apartmentId")
      );
      CREATE INDEX group_items_apartment ON apartment_group_items ("apartmentId");
      CREATE FUNCTION remove_ended_group_items() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM g.id FROM apartment_groups g
        JOIN apartment_group_items i ON i."groupId"=g.id
        WHERE g."userId"=NEW."userId" AND i."apartmentId"=NEW."apartmentId"
        ORDER BY g.id FOR UPDATE OF g;
        WITH removed AS (
          DELETE FROM apartment_group_items i USING apartment_groups g
          WHERE i."groupId"=g.id AND g."userId"=NEW."userId" AND i."apartmentId"=NEW."apartmentId"
          RETURNING i."groupId"
        )
        UPDATE apartment_groups SET version=version+1,"updatedAt"=now()
        WHERE id IN (SELECT "groupId" FROM removed);
        RETURN NEW;
      END $$;
      CREATE TRIGGER remove_ended_group_items AFTER UPDATE OF "endedAt" ON apartment_members
      FOR EACH ROW WHEN (OLD."endedAt" IS NULL AND NEW."endedAt" IS NOT NULL)
      EXECUTE FUNCTION remove_ended_group_items();
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP TRIGGER remove_ended_group_items ON apartment_members;
      DROP FUNCTION remove_ended_group_items();
      DROP TABLE apartment_group_items, apartment_groups;
    `);
  }
}
