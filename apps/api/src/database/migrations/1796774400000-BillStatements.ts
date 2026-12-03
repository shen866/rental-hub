import { MigrationInterface, QueryRunner } from 'typeorm';

export class BillStatements1796774400000 implements MigrationInterface {
  /** 历史系统按项出单，保留每张原单及其核销引用。新账单可包含多项费用。 */
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE SEQUENCE bill_statement_numbers;
      CREATE TABLE bill_statements (
        id uuid PRIMARY KEY,
        "leaseId" uuid NOT NULL REFERENCES leases(id),
        ref text NOT NULL DEFAULT ('ZD-' || nextval('bill_statement_numbers')::text),
        "issuedAt" timestamptz NOT NULL DEFAULT now(),
        "dueDate" date NOT NULL,
        "issueTransaction" bigint NOT NULL DEFAULT txid_current(),
        UNIQUE (id, "leaseId")
      );
      ALTER TABLE bills ADD COLUMN "statementId" uuid, ADD COLUMN "issuedAmount" numeric(12,2);
      INSERT INTO bill_statements (id, "leaseId", ref, "issuedAt", "dueDate")
        SELECT id, "leaseId", ref, "createdAt", COALESCE("dueDate","billingCycleStart") FROM bills
        WHERE confirmation = 'CONFIRMED' AND NOT "supersededByCheckout";
      UPDATE bills b SET "statementId" = s.id, "issuedAmount" = b."totalAmount"
        FROM bill_statements s WHERE b.id = s.id;
      ALTER TABLE bills ADD FOREIGN KEY ("statementId", "leaseId")
        REFERENCES bill_statements (id, "leaseId");
      CREATE INDEX idx_bills_statement ON bills ("statementId");
      CREATE FUNCTION issue_bill_statement() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP = 'UPDATE' AND OLD."statementId" IS NOT NULL THEN
          NEW."statementId" := OLD."statementId";
          NEW."issuedAmount" := OLD."issuedAmount";
          RETURN NEW;
        END IF;
        IF NEW.confirmation = 'CONFIRMED' AND NOT NEW."supersededByCheckout" THEN
          NEW."statementId" := COALESCE(NEW."statementId", NEW.id);
          INSERT INTO bill_statements (id, "leaseId", "dueDate")
            VALUES (NEW."statementId", NEW."leaseId", COALESCE(NEW."dueDate",NEW."billingCycleStart")) ON CONFLICT (id) DO NOTHING;
          IF NOT EXISTS (SELECT 1 FROM bill_statements WHERE id = NEW."statementId"
            AND "issueTransaction" = txid_current()) THEN
            RAISE EXCEPTION '已出具账单不能追加费用';
          END IF;
          NEW."issuedAmount" := NEW."totalAmount";
        ELSE
          NEW."statementId" := NULL;
          NEW."issuedAmount" := NULL;
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER issue_bill_statement BEFORE INSERT OR UPDATE ON bills
        FOR EACH ROW EXECUTE FUNCTION issue_bill_statement();
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DROP TRIGGER issue_bill_statement ON bills;
      DROP FUNCTION issue_bill_statement();
      ALTER TABLE bills DROP COLUMN "statementId", DROP COLUMN "issuedAmount";
      DROP TABLE bill_statements;
      DROP SEQUENCE bill_statement_numbers;
    `);
  }
}
