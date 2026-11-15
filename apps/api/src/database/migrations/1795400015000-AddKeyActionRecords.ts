import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddKeyActionRecords1795400015000 implements MigrationInterface {
  /** 新增发放退还流水，保留旧批次、押金及收退款历史。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE key_records (
      id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "leaseId" uuid NOT NULL REFERENCES leases(id),
      action varchar NOT NULL CHECK (action IN ('ISSUE', 'RETURN')), quantity integer NOT NULL CHECK (quantity >= 0),
      amount numeric(12,2) NOT NULL CHECK (amount >= 0), method varchar,
      "depositId" uuid REFERENCES deposits(id), "billId" uuid REFERENCES bills(id),
      "checkoutId" uuid, "operatorId" uuid, note varchar,
      "reversedAt" timestamp, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(
      `ALTER TABLE checkouts ADD COLUMN "keyRefundAmount" numeric(12,2)`,
    );
    await queryRunner.query(
      `CREATE INDEX ON key_records ("leaseId", "createdAt")`,
    );
  }

  down(): Promise<void> {
    return Promise.reject(
      new Error('钥匙收退流水包含实际业务记录，不支持破坏性回退'),
    );
  }
}
