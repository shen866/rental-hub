import { MigrationInterface, QueryRunner } from 'typeorm';

const repairColumns = `id, "apartmentId", type, description, assignee, status, cost, "costBearer",
  "expenseId", "billId", "createdById", "completedAt", "createdAt", "updatedAt"`;
const renovationColumns = `id, "apartmentId", type, description, "startDate", "endDate",
  status, "createdById", "completedAt", "createdAt", "updatedAt"`;

const repairValues = (row: string) => `${row}.id, room."apartmentId",
  ${row}.type::text::maintenance_work_orders_type_enum, ${row}.description, ${row}.assignee,
  ${row}.status::text::maintenance_work_orders_status_enum, ${row}.cost, ${row}."costBearer",
  ${row}."expenseId", ${row}."billId", ${row}."createdById", ${row}."completedAt", ${row}."createdAt", ${row}."updatedAt"`;

const renovationValues = (
  row: string,
) => `${row}.id, ${row}."apartmentId", 'RENOVATION',
  ${row}.title, ${row}."startDate", ${row}."endDate", ${row}.status::text::maintenance_work_orders_status_enum,
  ${row}."createdById", CASE WHEN ${row}.status = 'COMPLETED' THEN ${row}."updatedAt" END,
  ${row}."createdAt" AT TIME ZONE 'UTC', ${row}."updatedAt" AT TIME ZONE 'UTC'`;

/** 迁移先于应用切换，桥接旧 API 在切换前写入的新记录与状态。 */
async function bridgeLegacyWrites(queryRunner: QueryRunner) {
  await queryRunner.query(`
    CREATE FUNCTION mirror_legacy_work_order() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
      IF TG_OP = 'INSERT' THEN
        INSERT INTO maintenance_work_orders (${repairColumns})
          SELECT ${repairValues('NEW')} FROM rooms room WHERE room.id = NEW."roomId";
        INSERT INTO work_order_rooms ("workOrderId", "roomId") VALUES (NEW.id, NEW."roomId");
      ELSE
        UPDATE maintenance_work_orders SET
          status = NEW.status::text::maintenance_work_orders_status_enum,
          assignee = NEW.assignee, cost = NEW.cost, "costBearer" = NEW."costBearer",
          "expenseId" = NEW."expenseId", "billId" = NEW."billId",
          "completedAt" = NEW."completedAt", "updatedAt" = NEW."updatedAt"
          WHERE id = NEW.id AND status = OLD.status::text::maintenance_work_orders_status_enum;
      END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER mirror_legacy_work_order AFTER INSERT OR UPDATE ON work_orders
      FOR EACH ROW EXECUTE FUNCTION mirror_legacy_work_order()
  `);
  await queryRunner.query(`
    CREATE FUNCTION mirror_legacy_renovation() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
      IF TG_OP = 'INSERT' THEN
        INSERT INTO maintenance_work_orders (${renovationColumns}) VALUES (${renovationValues('NEW')});
        INSERT INTO work_order_rooms ("workOrderId", "roomId")
          SELECT DISTINCT NEW.id, unnest(NEW."roomIds");
      ELSE
        UPDATE maintenance_work_orders SET status = NEW.status::text::maintenance_work_orders_status_enum,
          "updatedAt" = NEW."updatedAt" AT TIME ZONE 'UTC',
          "completedAt" = CASE WHEN NEW.status = 'COMPLETED' THEN NEW."updatedAt" END
          WHERE id = NEW.id AND status = OLD.status::text::maintenance_work_orders_status_enum;
      END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER mirror_legacy_renovation AFTER INSERT OR UPDATE ON renovations
      FOR EACH ROW EXECUTE FUNCTION mirror_legacy_renovation()
  `);
}

/** 新版本的写入也同步到旧表，镜像回滚后仍能看到工单与施工限制。 */
async function keepRollbackProjections(queryRunner: QueryRunner) {
  await queryRunner.query(`
    CREATE FUNCTION project_new_work_order_rooms() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      wo maintenance_work_orders%ROWTYPE;
      room_ids uuid[];
    BEGIN
      IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
      SELECT * INTO STRICT wo FROM maintenance_work_orders WHERE id = NEW."workOrderId";
      IF wo.type = 'RENOVATION' THEN
        SELECT array_agg("roomId" ORDER BY "roomId") INTO room_ids
          FROM work_order_rooms WHERE "workOrderId" = wo.id;
        INSERT INTO renovations (id, "apartmentId", "roomIds", title, "startDate", "endDate",
          status, "createdById", "createdAt", "updatedAt")
        VALUES (wo.id, wo."apartmentId", room_ids, wo.description, wo."startDate", wo."endDate",
          wo.status::text::renovations_status_enum, wo."createdById",
          wo."createdAt" AT TIME ZONE 'UTC', wo."updatedAt" AT TIME ZONE 'UTC')
        ON CONFLICT (id) DO UPDATE SET "roomIds" = EXCLUDED."roomIds";
      ELSE
        INSERT INTO work_orders (id, "roomId", type, description, assignee, status, cost, "costBearer",
          "expenseId", "billId", "createdById", "completedAt", "createdAt", "updatedAt")
        VALUES (wo.id, NEW."roomId", wo.type::text::work_orders_type_enum, wo.description, wo.assignee,
          wo.status::text::work_orders_status_enum, wo.cost, wo."costBearer", wo."expenseId",
          wo."billId", wo."createdById", wo."completedAt", wo."createdAt", wo."updatedAt");
      END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER project_new_work_order_rooms AFTER INSERT ON work_order_rooms
      FOR EACH ROW EXECUTE FUNCTION project_new_work_order_rooms();

    CREATE FUNCTION project_work_order_state() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
      IF NEW.type = 'RENOVATION' THEN
        UPDATE renovations SET status = NEW.status::text::renovations_status_enum,
          "updatedAt" = NEW."updatedAt" AT TIME ZONE 'UTC' WHERE id = NEW.id;
      ELSE
        UPDATE work_orders SET status = NEW.status::text::work_orders_status_enum,
          assignee = NEW.assignee, cost = NEW.cost, "costBearer" = NEW."costBearer",
          "expenseId" = NEW."expenseId", "billId" = NEW."billId",
          "completedAt" = NEW."completedAt", "updatedAt" = NEW."updatedAt" WHERE id = NEW.id;
      END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER project_work_order_state AFTER UPDATE ON maintenance_work_orders
      FOR EACH ROW EXECUTE FUNCTION project_work_order_state()
  `);
}

export class UnifyWorkOrders1795400024000 implements MigrationInterface {
  /** 保留旧表供发布切换，统一工单沿用原 ID 及已关联的应收、应付。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `LOCK TABLE work_orders, renovations IN SHARE ROW EXCLUSIVE MODE`,
    );
    await queryRunner.query(`
      CREATE TYPE maintenance_work_orders_type_enum AS ENUM ('REPAIR', 'CLEANING', 'RENOVATION');
      CREATE TYPE maintenance_work_orders_status_enum AS ENUM ('REPORTED', 'ASSIGNED', 'PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
      CREATE TABLE maintenance_work_orders (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "apartmentId" uuid NOT NULL REFERENCES apartments(id),
        type maintenance_work_orders_type_enum NOT NULL,
        description text NOT NULL,
        assignee varchar,
        status maintenance_work_orders_status_enum NOT NULL DEFAULT 'REPORTED',
        cost numeric(12,2) NOT NULL DEFAULT 0,
        "costBearer" work_orders_costbearer_enum,
        "expenseId" uuid,
        "billId" uuid,
        "startDate" date,
        "endDate" date,
        "createdById" uuid NOT NULL,
        "completedAt" timestamptz,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT work_orders_valid_schedule CHECK (
          (type = 'RENOVATION' AND "startDate" IS NOT NULL AND "endDate" IS NOT NULL AND "endDate" >= "startDate"
            AND status IN ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'))
          OR (type <> 'RENOVATION' AND "startDate" IS NULL AND "endDate" IS NULL
            AND status IN ('REPORTED', 'ASSIGNED', 'COMPLETED', 'CANCELLED'))
        )
      );
      CREATE TABLE work_order_rooms (
        "workOrderId" uuid NOT NULL REFERENCES maintenance_work_orders(id) ON DELETE CASCADE,
        "roomId" uuid NOT NULL REFERENCES rooms(id),
        PRIMARY KEY ("workOrderId", "roomId")
      );
      CREATE INDEX work_order_rooms_room_id ON work_order_rooms ("roomId");
      CREATE INDEX work_orders_apartment_idx ON maintenance_work_orders ("apartmentId");
      CREATE INDEX work_orders_created_idx ON maintenance_work_orders ("createdAt" DESC, id DESC);
      CREATE INDEX work_orders_active_renovation_dates ON maintenance_work_orders ("startDate", "endDate")
        WHERE type = 'RENOVATION' AND status = 'IN_PROGRESS'
    `);
    await queryRunner.query(`
      INSERT INTO maintenance_work_orders (${repairColumns})
        SELECT ${repairValues('legacy')} FROM work_orders legacy JOIN rooms room ON room.id = legacy."roomId";
      INSERT INTO work_order_rooms ("workOrderId", "roomId")
        SELECT id, "roomId" FROM work_orders;
      INSERT INTO maintenance_work_orders (${renovationColumns})
        SELECT ${renovationValues('legacy')} FROM renovations legacy;
      INSERT INTO work_order_rooms ("workOrderId", "roomId")
        SELECT DISTINCT id, unnest("roomIds") FROM renovations
    `);
    await bridgeLegacyWrites(queryRunner);
    await keepRollbackProjections(queryRunner);
  }

  /** 镜像回滚无需撤销迁移，旧表在过渡期保留同步数据。 */
  async down(): Promise<void> {}
}
