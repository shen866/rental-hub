import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRenovationProjects1795400009000 implements MigrationInterface {
  /** 装修仅存工程和影响范围，房间本身保留真实占用状态。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE apartments SET status = CASE WHEN status = 'DRAFT' THEN 'PREPARING' WHEN status = 'EXPIRED' THEN 'PENDING' WHEN status = 'TERMINATED' THEN 'CLOSED' ELSE status::text END::apartments_status_enum`,
    );
    await queryRunner.query(
      `ALTER TABLE apartments ALTER COLUMN status SET DEFAULT 'PREPARING'`,
    );
    await queryRunner.query(
      `CREATE TYPE renovations_status_enum AS ENUM ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')`,
    );
    await queryRunner.query(`CREATE TABLE renovations (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "apartmentId" uuid NOT NULL REFERENCES apartments(id),
      "roomIds" uuid[] NOT NULL, title varchar NOT NULL, "startDate" date NOT NULL, "endDate" date NOT NULL,
      status renovations_status_enum NOT NULL DEFAULT 'PLANNED', "createdById" uuid NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT renovations_valid_dates CHECK ("endDate" >= "startDate"),
      CONSTRAINT renovations_nonempty_rooms CHECK (cardinality("roomIds") > 0)
    )`);
    await queryRunner.query(
      `CREATE INDEX renovations_active_dates ON renovations ("startDate", "endDate") WHERE status = 'IN_PROGRESS'`,
    );
    await queryRunner.query(
      `CREATE INDEX renovations_room_ids ON renovations USING gin ("roomIds")`,
    );
    await queryRunner.query(`UPDATE rooms r SET status = CASE WHEN a.status = 'OPERATING' THEN 'VACANT' ELSE 'PENDING_START' END::rooms_status_enum,
      "vacantSince" = CASE WHEN a.status = 'OPERATING' THEN CURRENT_TIMESTAMP ELSE NULL END
      FROM apartments a WHERE r."apartmentId"::text = a.id::text AND r.status = 'RENOVATING'`);
  }
  /** 保留工程与历史经营记录，应用回滚需先部署兼容版本。 */
  async down(): Promise<void> {}
}
