import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLeaseExtraCharges1795400014000 implements MigrationInterface {
  /** 扩展合同外收费与钥匙流水，不修改既有账单和历史押金。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE bills_source_enum ADD VALUE IF NOT EXISTS 'EXTRA'`,
    );
    await queryRunner.query(
      `ALTER TABLE deposits DROP CONSTRAINT "UQ_ed7f9832d01e2a85e1254faf42d"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX uq_room_deposit ON deposits ("leaseId") WHERE "type" = 'ROOM' AND "deletedAt" IS NULL`,
    );
    await queryRunner.query(`CREATE TABLE lease_charges (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "leaseId" uuid NOT NULL REFERENCES leases(id),
      name varchar NOT NULL, "monthlyAmount" numeric(12,2) NOT NULL CHECK ("monthlyAmount" > 0),
      "startDate" date NOT NULL, "stopDate" date, "nextMonth" integer NOT NULL,
      note varchar, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE INDEX ON lease_charges ("leaseId")`);
    await queryRunner.query(`CREATE TABLE key_deposit_policies (
      "apartmentId" uuid PRIMARY KEY REFERENCES apartments(id), "unitPrice" numeric(12,2) NOT NULL CHECK ("unitPrice" > 0))`);
    await queryRunner.query(`CREATE TABLE key_issues (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "leaseId" uuid NOT NULL REFERENCES leases(id),
      "depositId" uuid NOT NULL UNIQUE REFERENCES deposits(id), quantity integer NOT NULL CHECK (quantity > 0),
      returned integer NOT NULL DEFAULT 0, lost integer NOT NULL DEFAULT 0,
      "unitPrice" numeric(12,2) NOT NULL CHECK ("unitPrice" > 0), "createdAt" timestamp NOT NULL DEFAULT now(),
      CHECK (returned >= 0 AND lost >= 0 AND returned + lost <= quantity))`);
    await queryRunner.query(`CREATE INDEX ON key_issues ("leaseId")`);
    await queryRunner.query(`CREATE TABLE key_movements (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "issueId" uuid NOT NULL REFERENCES key_issues(id),
      returned integer NOT NULL, lost integer NOT NULL, "checkoutId" uuid, "billId" uuid,
      note varchar, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE INDEX ON key_movements ("checkoutId")`);
    await queryRunner.query(
      `ALTER TABLE checkouts ADD COLUMN "extraFees" jsonb NOT NULL DEFAULT '[]', ADD COLUMN "returnedKeyCount" integer`,
    );
  }

  down(): Promise<void> {
    return Promise.reject(
      new Error('合同外收费包含资金与交付事实，不支持破坏性回退'),
    );
  }
}
