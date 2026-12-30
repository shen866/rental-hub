import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 新预约归登记账号。旧预约仍由原公寓授权，不能按最后一次跟进人转移归属。 */
export class AccountVisits1797638400034 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
 CREATE TABLE account_visits(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 "operatorId" uuid NOT NULL REFERENCES users(id),
 "contactName" varchar(100) NOT NULL,phone varchar(11) NOT NULL,
 "startsAt" timestamptz NOT NULL,note varchar(500) NOT NULL,
 version int NOT NULL DEFAULT 1,"closedAt" timestamptz,
 region varchar(100),layout varchar(100),"minRent" integer,"maxRent" integer);
 CREATE UNIQUE INDEX account_visit_time ON account_visits("operatorId",phone,"startsAt") WHERE "closedAt" IS NULL;
 CREATE INDEX account_visit_order ON account_visits("operatorId","startsAt",id);
 ALTER TABLE account_visits ENABLE ROW LEVEL SECURITY;
 CREATE POLICY own_visits ON account_visits USING ("operatorId"=NULLIF(current_setting('app.visit_actor',true),'')::uuid);
 CREATE POLICY authorized_visits ON leasing_visits USING ("scopeId"=ANY(NULLIF(current_setting('app.visit_apartments',true),'')::uuid[]))
 WITH CHECK ("scopeId"=ANY(NULLIF(current_setting('app.visit_apartments',true),'')::uuid[]) AND "roomId" IS NULL);
 `);
  }
  async down(runner: QueryRunner) {
    await runner.query(`
 LOCK TABLE account_visits IN ACCESS EXCLUSIVE MODE;
 DO $$ BEGIN IF EXISTS (SELECT FROM account_visits) THEN RAISE EXCEPTION '已有账号预约，不能无损回退'; END IF; END $$;
 DROP TABLE account_visits;
 DROP POLICY authorized_visits ON leasing_visits;`);
  }
}
