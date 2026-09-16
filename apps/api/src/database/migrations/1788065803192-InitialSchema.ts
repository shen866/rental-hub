import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1788065803192 implements MigrationInterface {
  name = 'InitialSchema1788065803192';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."outbox_events_status_enum" AS ENUM('PENDING', 'DISPATCHED', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "outbox_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "eventType" character varying NOT NULL, "aggregateType" character varying NOT NULL, "aggregateId" character varying NOT NULL, "payload" jsonb NOT NULL, "status" "public"."outbox_events_status_enum" NOT NULL DEFAULT 'PENDING', "attempts" integer NOT NULL DEFAULT '0', "dispatchedAt" TIMESTAMP WITH TIME ZONE, "lastError" text, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_6689a16c00d09b8089f6237f1d2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e10d0e4896a0f24c546f88b84f" ON "outbox_events"  ("status", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE TABLE "roles" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying NOT NULL, "name" character varying NOT NULL, "description" character varying, "permissions" text array NOT NULL, "system" boolean NOT NULL DEFAULT false, "isTemplate" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_f6d54f95c31b73fb1bdd8e91d0c" UNIQUE ("code"), CONSTRAINT "PK_c1433d71a4838793a49dcad46ab" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "phone" character varying NOT NULL, "username" character varying NOT NULL, "passwordHash" character varying NOT NULL, "roleId" uuid, "passwordChangedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_a000cca60bcf04454e727699490" UNIQUE ("phone"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."rooms_status_enum" AS ENUM('VACANT', 'OCCUPIED', 'MAINTENANCE', 'SELF_USE')`,
    );
    await queryRunner.query(
      `CREATE TABLE "rooms" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "apartmentId" uuid NOT NULL, "roomNo" character varying NOT NULL, "floor" integer, "layout" character varying NOT NULL, "area" numeric(10,2), "furnishings" text array NOT NULL DEFAULT '{}', "status" "public"."rooms_status_enum" NOT NULL DEFAULT 'VACANT', "targetRent" numeric(12,2), "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "UQ_3576643c6b3129a4828090b1f38" UNIQUE ("apartmentId", "roomNo"), CONSTRAINT "PK_0368a2d7c215f2d0458a54933f2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "apartments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "address" character varying NOT NULL, "currentMasterLeaseId" character varying, "floors" integer, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_f6058e85d6d715dbe22b72fe722" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "landlords" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "phone" character varying NOT NULL, "idNumber" character varying, "bankAccount" character varying, "bankName" character varying, "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_6d4f2822376966a2c9fe612b66a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "tenants" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "phone" character varying NOT NULL, "idNumber" character varying, "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_53be67a04681c66b87ee27c9321" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."deposit_transactions_type_enum" AS ENUM('CHARGE', 'REFUND', 'DEDUCT')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."deposit_transactions_method_enum" AS ENUM('CASH', 'WECHAT', 'ALIPAY', 'BANK_TRANSFER', 'OTHER', 'DEPOSIT_DEDUCT')`,
    );
    await queryRunner.query(
      `CREATE TABLE "deposit_transactions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "depositId" uuid NOT NULL, "type" "public"."deposit_transactions_type_enum" NOT NULL, "amount" numeric(12,2) NOT NULL, "method" "public"."deposit_transactions_method_enum", "operatorId" character varying, "paymentId" character varying, "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_40b622c6ce8f9887736b0fdb420" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1e8b7db9d8b656c9bf15d27dd3" ON "deposit_transactions"  ("depositId", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."deposits_type_enum" AS ENUM('ROOM', 'KEY')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."deposits_status_enum" AS ENUM('UNPAID', 'PARTIAL', 'PAID', 'REFUNDED', 'DEDUCTED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "deposits" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "leaseId" uuid NOT NULL, "billId" character varying, "type" "public"."deposits_type_enum" NOT NULL, "amount" numeric(12,2) NOT NULL, "paidAmount" numeric(12,2) NOT NULL DEFAULT '0', "refundedAmount" numeric(12,2) NOT NULL DEFAULT '0', "deductedAmount" numeric(12,2) NOT NULL DEFAULT '0', "status" "public"."deposits_status_enum" NOT NULL DEFAULT 'UNPAID', "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "UQ_ed7f9832d01e2a85e1254faf42d" UNIQUE ("leaseId", "type"), CONSTRAINT "PK_f49ba0cd446eaf7abb4953385d9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."lease_fees_type_enum" AS ENUM('MANAGEMENT', 'SANITATION', 'ELEVATOR', 'PROPERTY', 'NETWORK', 'OTHER')`,
    );
    await queryRunner.query(
      `CREATE TABLE "lease_fees" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "leaseId" uuid NOT NULL, "type" "public"."lease_fees_type_enum" NOT NULL, "name" character varying NOT NULL, "amount" numeric(10,2) NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_7ec1ec323415db9b75b8952ae15" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."leases_rentcycle_enum" AS ENUM('MONTHLY', 'QUARTERLY', 'YEARLY')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."leases_status_enum" AS ENUM('DRAFT', 'ACTIVE', 'TERMINATED', 'EXPIRED', 'RENEWED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "leases" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "roomId" uuid NOT NULL, "tenantId" uuid NOT NULL, "startDate" date NOT NULL, "endDate" date NOT NULL, "rentAmount" numeric(12,2) NOT NULL, "rentCycle" "public"."leases_rentcycle_enum" NOT NULL DEFAULT 'MONTHLY', "depositAmount" numeric(12,2) NOT NULL DEFAULT '0', "keyDepositAmount" numeric(12,2) NOT NULL DEFAULT '0', "waterUnitPrice" numeric(10,2) NOT NULL, "powerUnitPrice" numeric(10,2) NOT NULL, "status" "public"."leases_status_enum" NOT NULL DEFAULT 'DRAFT', "terminatedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_2668e338ab2d27079170ea55ea2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_beb5b0712c10151e609a607eac" ON "leases"  ("roomId") WHERE status IN ('ACTIVE','EXPIRED')`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a983ca92dd5c9f567b4b9553cb" ON "leases"  ("roomId", "status") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."master_leases_rentcycle_enum" AS ENUM('MONTHLY', 'QUARTERLY', 'YEARLY')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."master_leases_utilitybillingmode_enum" AS ENUM('METERED', 'LANDLORD_BILL')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."master_leases_status_enum" AS ENUM('DRAFT', 'ACTIVE', 'EXPIRED', 'RENEWED', 'TERMINATED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "master_leases" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "apartmentId" uuid NOT NULL, "landlordId" uuid NOT NULL, "rentAmount" numeric(12,2) NOT NULL, "rentCycle" "public"."master_leases_rentcycle_enum" NOT NULL DEFAULT 'MONTHLY', "depositAmount" numeric(12,2) NOT NULL DEFAULT '0', "waterUnitPrice" numeric(10,2) NOT NULL, "powerUnitPrice" numeric(10,2) NOT NULL, "utilityBillingMode" "public"."master_leases_utilitybillingmode_enum" NOT NULL DEFAULT 'METERED', "freeRentDays" integer NOT NULL DEFAULT '0', "rentStartDate" date, "escalations" jsonb NOT NULL DEFAULT '[]', "startDate" date NOT NULL, "endDate" date NOT NULL, "status" "public"."master_leases_status_enum" NOT NULL DEFAULT 'DRAFT', "terminatedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_876de5d1968cddbaf8cd78ec327" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_5d5e6b24beafb257e74626b933" ON "master_leases"  ("apartmentId") WHERE status IN ('ACTIVE','EXPIRED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."expense_items_category_enum" AS ENUM('RENT', 'UTILITY', 'OTHER')`,
    );
    await queryRunner.query(
      `CREATE TABLE "expense_items" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "expenseId" uuid NOT NULL, "category" "public"."expense_items_category_enum" NOT NULL, "name" character varying NOT NULL, "amount" numeric(12,2) NOT NULL DEFAULT '0', "periodStart" date NOT NULL, "periodEnd" date NOT NULL, "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_6fd381fa4fa54678572a7aa534d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."expenses_status_enum" AS ENUM('UNPAID', 'PENDING', 'PAID', 'VOID')`,
    );
    await queryRunner.query(
      `CREATE TABLE "expenses" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "masterLeaseId" uuid NOT NULL, "billingDate" date NOT NULL, "dueDate" date NOT NULL, "status" "public"."expenses_status_enum" NOT NULL DEFAULT 'UNPAID', "totalAmount" numeric(12,2) NOT NULL DEFAULT '0', "paidAmount" numeric(12,2) NOT NULL DEFAULT '0', "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_94c3ceb17e3140abc9282c20610" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_2f989091d9e5e4191652039e7a" ON "expenses"  ("masterLeaseId", "billingDate") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."disbursements_method_enum" AS ENUM('CASH', 'WECHAT', 'ALIPAY', 'BANK_TRANSFER', 'OTHER', 'DEPOSIT_DEDUCT')`,
    );
    await queryRunner.query(
      `CREATE TABLE "disbursements" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "expenseId" uuid NOT NULL, "paidById" uuid NOT NULL, "amount" numeric(12,2) NOT NULL, "method" "public"."disbursements_method_enum" NOT NULL, "paidAt" TIMESTAMP WITH TIME ZONE NOT NULL, "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_2f9ea0e5b8382113aaa3e51cdfa" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_88c3a570b7ffc6cdeb17fad6a4" ON "disbursements"  ("expenseId", "paidAt") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."landlord_deposits_status_enum" AS ENUM('UNPAID', 'PARTIAL', 'PAID', 'REFUNDED', 'DEDUCTED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "landlord_deposits" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "masterLeaseId" uuid NOT NULL, "amount" numeric(12,2) NOT NULL, "paidAmount" numeric(12,2) NOT NULL DEFAULT '0', "deductedAmount" numeric(12,2) NOT NULL DEFAULT '0', "refundedAmount" numeric(12,2) NOT NULL DEFAULT '0', "status" "public"."landlord_deposits_status_enum" NOT NULL DEFAULT 'UNPAID', "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5ac9a559f26ec9e49106bf88b45" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."landlord_deposit_transactions_type_enum" AS ENUM('PAY', 'DEDUCT', 'RECOVER')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."landlord_deposit_transactions_method_enum" AS ENUM('CASH', 'WECHAT', 'ALIPAY', 'BANK_TRANSFER', 'OTHER', 'DEPOSIT_DEDUCT')`,
    );
    await queryRunner.query(
      `CREATE TABLE "landlord_deposit_transactions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "landlordDepositId" uuid NOT NULL, "type" "public"."landlord_deposit_transactions_type_enum" NOT NULL, "amount" numeric(12,2) NOT NULL, "method" "public"."landlord_deposit_transactions_method_enum", "paidAt" TIMESTAMP WITH TIME ZONE NOT NULL, "operatorId" character varying, "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_8183a9a658dfe29e13a0c5f3e30" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_16dd5debea3317e4bcf8e3d46f" ON "landlord_deposit_transactions"  ("landlordDepositId", "paidAt") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."meters_scope_enum" AS ENUM('ROOM', 'APARTMENT')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."meters_type_enum" AS ENUM('WATER', 'POWER')`,
    );
    await queryRunner.query(
      `CREATE TABLE "meters" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "scope" "public"."meters_scope_enum" NOT NULL, "type" "public"."meters_type_enum" NOT NULL, "roomId" uuid, "apartmentId" uuid, "code" character varying NOT NULL, "multiplier" numeric(10,3) NOT NULL DEFAULT '1', "initialValue" numeric(12,2) NOT NULL DEFAULT '0', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_0a71b52dbb545fa36efaf070583" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."payments_method_enum" AS ENUM('CASH', 'WECHAT', 'ALIPAY', 'BANK_TRANSFER', 'OTHER', 'DEPOSIT_DEDUCT')`,
    );
    await queryRunner.query(
      `CREATE TABLE "payments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "billId" uuid NOT NULL, "recordedById" uuid NOT NULL, "amount" numeric(12,2) NOT NULL, "discountAmount" numeric(12,2) NOT NULL DEFAULT '0', "method" "public"."payments_method_enum" NOT NULL, "paidAt" TIMESTAMP WITH TIME ZONE NOT NULL, "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_197ab7af18c93fbb0c9b28b4a59" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_80e55cfa5110e4d299b3a8b950" ON "payments"  ("billId", "paidAt") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."bills_status_enum" AS ENUM('UNPAID', 'PENDING', 'PAID', 'VOID', 'WRITTEN_OFF')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."bills_source_enum" AS ENUM('PERIODIC', 'SETTLEMENT', 'DEPOSIT')`,
    );
    await queryRunner.query(
      `CREATE TABLE "bills" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "leaseId" uuid NOT NULL, "billingDate" date NOT NULL, "dueDate" date NOT NULL, "status" "public"."bills_status_enum" NOT NULL DEFAULT 'UNPAID', "source" "public"."bills_source_enum" NOT NULL DEFAULT 'PERIODIC', "totalAmount" numeric(12,2) NOT NULL DEFAULT '0', "paidAmount" numeric(12,2) NOT NULL DEFAULT '0', "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_a56215dfcb525755ec832cc80b7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_d5ed0f148fe808a95156615976" ON "bills"  ("leaseId", "billingDate") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."bill_items_category_enum" AS ENUM('RENT', 'UTILITY', 'FEE', 'DEPOSIT', 'OTHER')`,
    );
    await queryRunner.query(
      `CREATE TABLE "bill_items" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "billId" uuid NOT NULL, "category" "public"."bill_items_category_enum" NOT NULL, "name" character varying NOT NULL, "amount" numeric(12,2) NOT NULL DEFAULT '0', "periodStart" date NOT NULL, "periodEnd" date NOT NULL, "note" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_729cb3e07036682e6695f4bac3f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "meter_readings" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "meterId" uuid NOT NULL, "leaseId" uuid, "masterLeaseId" character varying, "month" date NOT NULL, "value" numeric(12,2) NOT NULL, "usageOffset" numeric(16,2) NOT NULL DEFAULT 0, "transition" jsonb, "note" character varying, "correctedAt" TIMESTAMP WITH TIME ZONE, "correctedById" uuid, "correctionNote" character varying, "previousValue" numeric(12,2), "previousMonth" date, "deletedAt" timestamp, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_e1a17bbc8bfc32c9d70adc7c2bc" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_meter_readings_lease_month" ON "meter_readings" ("leaseId", "month")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_readings_lease_month" ON "meter_readings" ("meterId", "leaseId", "month") WHERE "leaseId" IS NOT NULL AND "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_readings_master_month" ON "meter_readings" ("meterId", "masterLeaseId", "month") WHERE "masterLeaseId" IS NOT NULL AND "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_readings_orphan_month" ON "meter_readings" ("meterId", "month") WHERE "leaseId" IS NULL AND "masterLeaseId" IS NULL AND "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."checkouts_status_enum" AS ENUM('PENDING', 'INSPECTED', 'SETTLED', 'VOID')`,
    );
    await queryRunner.query(
      `CREATE TABLE "checkouts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "leaseId" uuid, "masterLeaseId" uuid, "status" "public"."checkouts_status_enum" NOT NULL DEFAULT 'PENDING', "inspectionNote" text, "damageDeduction" numeric(12,2) NOT NULL DEFAULT '0', "terminateDate" date, "finalWaterReading" numeric(12,2), "finalPowerReading" numeric(12,2), "tailBillId" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5800730d89f4137fc18770e4d4d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."settlements_status_enum" AS ENUM('PENDING', 'SETTLED', 'VOID')`,
    );
    await queryRunner.query(
      `CREATE TABLE "settlements" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "checkoutId" uuid NOT NULL, "leaseId" character varying, "masterLeaseId" character varying, "unpaidAmount" numeric(12,2) NOT NULL DEFAULT '0', "utilityAmount" numeric(12,2) NOT NULL DEFAULT '0', "damageAmount" numeric(12,2) NOT NULL DEFAULT '0', "depositAppliedAmount" numeric(12,2) NOT NULL DEFAULT '0', "depositReturnedAmount" numeric(12,2) NOT NULL DEFAULT '0', "outstandingAmount" numeric(12,2) NOT NULL DEFAULT '0', "status" "public"."settlements_status_enum" NOT NULL DEFAULT 'PENDING', "voidedAt" TIMESTAMP WITH TIME ZONE, "voidReason" text, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5f523ce152b84e818bff9467aab" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "FK_368e146b785b574f42ae9e53d5e" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "rooms" ADD CONSTRAINT "FK_0ddda91fffca326911e878baabf" FOREIGN KEY ("apartmentId") REFERENCES "apartments"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "deposit_transactions" ADD CONSTRAINT "FK_507d5a9546b69ae155074386c2e" FOREIGN KEY ("depositId") REFERENCES "deposits"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "deposits" ADD CONSTRAINT "FK_ca71cc7c1463655c47efb0614c7" FOREIGN KEY ("leaseId") REFERENCES "leases"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "lease_fees" ADD CONSTRAINT "FK_be6e720414ad087aedc826779d3" FOREIGN KEY ("leaseId") REFERENCES "leases"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ADD CONSTRAINT "FK_431e74d7fba742e33fe82009e83" FOREIGN KEY ("roomId") REFERENCES "rooms"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ADD CONSTRAINT "FK_175030e58c0d1accdb888a431d8" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ADD CONSTRAINT "FK_2d87ba54e88ddd1512dd7e3a732" FOREIGN KEY ("apartmentId") REFERENCES "apartments"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ADD CONSTRAINT "FK_0cb88bc43d436af3a6863d68cd9" FOREIGN KEY ("landlordId") REFERENCES "landlords"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "expense_items" ADD CONSTRAINT "FK_4ef0d3dc92b0892e7583570df13" FOREIGN KEY ("expenseId") REFERENCES "expenses"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD CONSTRAINT "FK_6793a8f6f9ef0eab741455e7a39" FOREIGN KEY ("masterLeaseId") REFERENCES "master_leases"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "disbursements" ADD CONSTRAINT "FK_bb27b0595785aa80357824f733e" FOREIGN KEY ("expenseId") REFERENCES "expenses"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "disbursements" ADD CONSTRAINT "FK_3421a8beca1fa7095863142591c" FOREIGN KEY ("paidById") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "landlord_deposits" ADD CONSTRAINT "FK_56ccb38dd782e9f9aafd4fa97c8" FOREIGN KEY ("masterLeaseId") REFERENCES "master_leases"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "landlord_deposit_transactions" ADD CONSTRAINT "FK_802e098b63faa60e3035820a547" FOREIGN KEY ("landlordDepositId") REFERENCES "landlord_deposits"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "meters" ADD CONSTRAINT "FK_ffa3e616056d0a47ee2c0b4874f" FOREIGN KEY ("roomId") REFERENCES "rooms"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "meters" ADD CONSTRAINT "FK_234712e66af021402a27205d0a2" FOREIGN KEY ("apartmentId") REFERENCES "apartments"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "FK_566f88b54bf6a0f477b14e8daa5" FOREIGN KEY ("billId") REFERENCES "bills"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "FK_6fd182b885ee75c7e0ba258062e" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "bills" ADD CONSTRAINT "FK_15d1f9a07357b4b163934b0700b" FOREIGN KEY ("leaseId") REFERENCES "leases"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "bill_items" ADD CONSTRAINT "FK_b58e05ac79f151ff015d70e122e" FOREIGN KEY ("billId") REFERENCES "bills"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" ADD CONSTRAINT "FK_7b38c2bbd133dd2ec81724eec11" FOREIGN KEY ("meterId") REFERENCES "meters"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" ADD CONSTRAINT "FK_5f62031b7ba27927b17bbb146a0" FOREIGN KEY ("leaseId") REFERENCES "leases"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "checkouts" ADD CONSTRAINT "FK_731847f9396d1f68113186665c1" FOREIGN KEY ("leaseId") REFERENCES "leases"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "checkouts" ADD CONSTRAINT "FK_67b5ed13359ecc2beb21a8b9853" FOREIGN KEY ("masterLeaseId") REFERENCES "master_leases"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "settlements" ADD CONSTRAINT "FK_c3e94176395df213e5952836f3b" FOREIGN KEY ("checkoutId") REFERENCES "checkouts"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "settlements" DROP CONSTRAINT "FK_c3e94176395df213e5952836f3b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "checkouts" DROP CONSTRAINT "FK_67b5ed13359ecc2beb21a8b9853"`,
    );
    await queryRunner.query(
      `ALTER TABLE "checkouts" DROP CONSTRAINT "FK_731847f9396d1f68113186665c1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" DROP CONSTRAINT "FK_5f62031b7ba27927b17bbb146a0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "meter_readings" DROP CONSTRAINT "FK_7b38c2bbd133dd2ec81724eec11"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bill_items" DROP CONSTRAINT "FK_b58e05ac79f151ff015d70e122e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bills" DROP CONSTRAINT "FK_15d1f9a07357b4b163934b0700b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_6fd182b885ee75c7e0ba258062e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_566f88b54bf6a0f477b14e8daa5"`,
    );
    await queryRunner.query(
      `ALTER TABLE "meters" DROP CONSTRAINT "FK_234712e66af021402a27205d0a2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "meters" DROP CONSTRAINT "FK_ffa3e616056d0a47ee2c0b4874f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "landlord_deposit_transactions" DROP CONSTRAINT "FK_802e098b63faa60e3035820a547"`,
    );
    await queryRunner.query(
      `ALTER TABLE "landlord_deposits" DROP CONSTRAINT "FK_56ccb38dd782e9f9aafd4fa97c8"`,
    );
    await queryRunner.query(
      `ALTER TABLE "disbursements" DROP CONSTRAINT "FK_3421a8beca1fa7095863142591c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "disbursements" DROP CONSTRAINT "FK_bb27b0595785aa80357824f733e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP CONSTRAINT "FK_6793a8f6f9ef0eab741455e7a39"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expense_items" DROP CONSTRAINT "FK_4ef0d3dc92b0892e7583570df13"`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" DROP CONSTRAINT "FK_0cb88bc43d436af3a6863d68cd9"`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" DROP CONSTRAINT "FK_2d87ba54e88ddd1512dd7e3a732"`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" DROP CONSTRAINT "FK_175030e58c0d1accdb888a431d8"`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" DROP CONSTRAINT "FK_431e74d7fba742e33fe82009e83"`,
    );
    await queryRunner.query(
      `ALTER TABLE "lease_fees" DROP CONSTRAINT "FK_be6e720414ad087aedc826779d3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "deposits" DROP CONSTRAINT "FK_ca71cc7c1463655c47efb0614c7"`,
    );
    await queryRunner.query(
      `ALTER TABLE "deposit_transactions" DROP CONSTRAINT "FK_507d5a9546b69ae155074386c2e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rooms" DROP CONSTRAINT "FK_0ddda91fffca326911e878baabf"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP CONSTRAINT "FK_368e146b785b574f42ae9e53d5e"`,
    );
    await queryRunner.query(`DROP TABLE "settlements"`);
    await queryRunner.query(`DROP TYPE "public"."settlements_status_enum"`);
    await queryRunner.query(`DROP TABLE "checkouts"`);
    await queryRunner.query(`DROP TYPE "public"."checkouts_status_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_be4b588a06113f0c4bc72e69bb"`,
    );
    await queryRunner.query(`DROP TABLE "meter_readings"`);
    await queryRunner.query(`DROP TABLE "bill_items"`);
    await queryRunner.query(`DROP TYPE "public"."bill_items_category_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_d5ed0f148fe808a95156615976"`,
    );
    await queryRunner.query(`DROP TABLE "bills"`);
    await queryRunner.query(`DROP TYPE "public"."bills_source_enum"`);
    await queryRunner.query(`DROP TYPE "public"."bills_status_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_80e55cfa5110e4d299b3a8b950"`,
    );
    await queryRunner.query(`DROP TABLE "payments"`);
    await queryRunner.query(`DROP TYPE "public"."payments_method_enum"`);
    await queryRunner.query(`DROP TABLE "meters"`);
    await queryRunner.query(`DROP TYPE "public"."meters_type_enum"`);
    await queryRunner.query(`DROP TYPE "public"."meters_scope_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_16dd5debea3317e4bcf8e3d46f"`,
    );
    await queryRunner.query(`DROP TABLE "landlord_deposit_transactions"`);
    await queryRunner.query(
      `DROP TYPE "public"."landlord_deposit_transactions_method_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."landlord_deposit_transactions_type_enum"`,
    );
    await queryRunner.query(`DROP TABLE "landlord_deposits"`);
    await queryRunner.query(
      `DROP TYPE "public"."landlord_deposits_status_enum"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_88c3a570b7ffc6cdeb17fad6a4"`,
    );
    await queryRunner.query(`DROP TABLE "disbursements"`);
    await queryRunner.query(`DROP TYPE "public"."disbursements_method_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_2f989091d9e5e4191652039e7a"`,
    );
    await queryRunner.query(`DROP TABLE "expenses"`);
    await queryRunner.query(`DROP TYPE "public"."expenses_status_enum"`);
    await queryRunner.query(`DROP TABLE "expense_items"`);
    await queryRunner.query(`DROP TYPE "public"."expense_items_category_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5d5e6b24beafb257e74626b933"`,
    );
    await queryRunner.query(`DROP TABLE "master_leases"`);
    await queryRunner.query(`DROP TYPE "public"."master_leases_status_enum"`);
    await queryRunner.query(
      `DROP TYPE "public"."master_leases_utilitybillingmode_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."master_leases_rentcycle_enum"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a983ca92dd5c9f567b4b9553cb"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_beb5b0712c10151e609a607eac"`,
    );
    await queryRunner.query(`DROP TABLE "leases"`);
    await queryRunner.query(`DROP TYPE "public"."leases_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."leases_rentcycle_enum"`);
    await queryRunner.query(`DROP TABLE "lease_fees"`);
    await queryRunner.query(`DROP TYPE "public"."lease_fees_type_enum"`);
    await queryRunner.query(`DROP TABLE "deposits"`);
    await queryRunner.query(`DROP TYPE "public"."deposits_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."deposits_type_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_1e8b7db9d8b656c9bf15d27dd3"`,
    );
    await queryRunner.query(`DROP TABLE "deposit_transactions"`);
    await queryRunner.query(
      `DROP TYPE "public"."deposit_transactions_method_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."deposit_transactions_type_enum"`,
    );
    await queryRunner.query(`DROP TABLE "tenants"`);
    await queryRunner.query(`DROP TABLE "landlords"`);
    await queryRunner.query(`DROP TABLE "apartments"`);
    await queryRunner.query(`DROP TABLE "rooms"`);
    await queryRunner.query(`DROP TYPE "public"."rooms_status_enum"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TABLE "roles"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e10d0e4896a0f24c546f88b84f"`,
    );
    await queryRunner.query(`DROP TABLE "outbox_events"`);
    await queryRunner.query(`DROP TYPE "public"."outbox_events_status_enum"`);
  }
}
