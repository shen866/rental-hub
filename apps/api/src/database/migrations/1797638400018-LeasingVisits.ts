import type { MigrationInterface, QueryRunner } from 'typeorm';

export class LeasingVisits1797638400018 implements MigrationInterface {
  /** 新表直接启用公寓隔离，兼容运行角色已准备和首次初始化两条路径。 */
  async up(runner: QueryRunner) {
    const scope = "NULLIF(current_setting('app.apartment_id',true),'')::uuid";
    await runner.query(`CREATE TABLE leasing_visits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 "scopeId" uuid NOT NULL DEFAULT ${scope} REFERENCES apartments(id),
 "roomId" uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
 "contactName" varchar(100) NOT NULL, phone varchar(11) NOT NULL,
 "startsAt" timestamptz NOT NULL,note varchar(500) NOT NULL,
 version int NOT NULL DEFAULT 1, "closedAt" timestamptz,
 "operatorId" uuid NOT NULL REFERENCES users(id));
 CREATE UNIQUE INDEX one_room_visit_time ON leasing_visits("scopeId","roomId","startsAt") WHERE "closedAt" IS NULL;
 CREATE INDEX visit_order ON leasing_visits("scopeId","startsAt",id);
 CREATE TABLE lease_move_ins (
 "scopeId" uuid NOT NULL DEFAULT ${scope} REFERENCES apartments(id),
 "leaseId" uuid PRIMARY KEY REFERENCES leases(id) ON DELETE CASCADE,
 "operatorId" uuid NOT NULL REFERENCES users(id), "receivedAt" timestamptz NOT NULL DEFAULT now(),
 note varchar(500) NOT NULL);`);
    for (const [table, parent, column] of [
      ['leasing_visits', 'rooms', 'roomId'],
      ['lease_move_ins', 'leases', 'leaseId'],
    ])
      await runner.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
 CREATE POLICY current_apartment ON ${table} USING ("scopeId"=${scope}) WITH CHECK ("scopeId"=${scope} AND EXISTS (SELECT 1 FROM ${parent} p WHERE p.id=${table}."${column}"));`);
  }
  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE lease_move_ins,leasing_visits');
  }
}
