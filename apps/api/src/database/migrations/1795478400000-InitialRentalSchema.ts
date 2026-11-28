import { MigrationInterface, QueryRunner } from 'typeorm';

const textTables = [
  'apartments',
  'billing_attempts',
  'bill_audits',
  'bill_refunds',
  'bills',
  'bookings',
  'checkouts',
  'deposit_transactions',
  'deposits',
  'disbursements',
  'expense_audits',
  'expense_items',
  'expenses',
  'fee_types',
  'import_batches',
  'key_records',
  'landlord_deposit_transactions',
  'landlord_deposits',
  'lease_amendments',
  'lease_charges',
  'lease_contracts',
  'lease_fees',
  'leases',
  'maintenance_work_orders',
  'management_handovers',
  'master_lease_termination_task_steps',
  'master_lease_termination_tasks',
  'master_leases',
  'meter_readings',
  'meters',
  'operation_audits',
  'outbox_events',
  'payment_allocations',
  'payment_refunds',
  'payments',
  'role_permission_history',
  'roles',
  'rooms',
  'settlements',
  'system_state',
  'users',
  'utility_statements',
];

/** 从实际列定义选取可空文本，保留枚举、JSON 快照及非空约束的原有语义。 */
async function normalizeOptionalText(db: QueryRunner) {
  const columns = (await db.query(
    `SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=current_schema()
     AND table_name=ANY($1) AND is_nullable='YES' AND data_type IN ('text','character varying') ORDER BY table_name, ordinal_position`,
    [textTables],
  )) as { table_name: string; column_name: string }[];
  for (const table of textTables) {
    const fields = columns
      .filter((row) => row.table_name === table)
      .map((row) => '"' + row.column_name.replaceAll('"', '""') + '"');
    if (!fields.length) continue;
    const blank = (field: string) => field + " ~ '^[[:space:]]*$'";
    const invalid = fields.map(blank).join(' OR ');
    const normalize = fields
      .map(
        (field) =>
          `IF ${blank('NEW.' + field)} THEN NEW.${field} := NULL; END IF;`,
      )
      .join(' ');
    await db.query(`CREATE FUNCTION normalize_optional_text_${table}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN ${normalize} RETURN NEW; END $$;
      CREATE TRIGGER normalize_optional_text BEFORE INSERT OR UPDATE OF ${fields.join(', ')} ON ${table} FOR EACH ROW EXECUTE FUNCTION normalize_optional_text_${table}();
      ALTER TABLE ${table} ADD CONSTRAINT chk_optional_text_nonblank CHECK (NOT (${invalid}))`);
  }
}

/** 首次安装的 PostgreSQL 16 基线，包含业务约束、索引和初始化设置。 */
export class InitialRentalSchema1795478400000 implements MigrationInterface {
  /** 在空库创建完整结构，随后建立默认系统状态和费用字典。 */
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;

CREATE TYPE public.apartments_status_enum AS ENUM (
    'DRAFT',
    'PENDING_DELIVERY',
    'DELIVERY_OVERDUE',
    'DELIVERED',
    'TERMINATED',
    'OPERATING',
    'EXPIRED',
    'PREPARING',
    'PENDING',
    'CLOSED'
);

CREATE TYPE public.bills_category_enum AS ENUM (
    'RENT',
    'UTILITY',
    'FEE',
    'DEPOSIT',
    'OTHER',
    'REPAIR'
);

CREATE TYPE public.bills_confirmation_enum AS ENUM (
    'CONFIRMED',
    'MISSING_READING',
    'INVALID_READING'
);

CREATE TYPE public.bills_source_enum AS ENUM (
    'PERIODIC',
    'SETTLEMENT',
    'DEPOSIT',
    'HISTORY',
    'WORK_ORDER',
    'EXTRA',
    'INITIAL'
);

CREATE TYPE public.bills_status_enum AS ENUM (
    'UNPAID',
    'PENDING',
    'PAID',
    'VOID',
    'WRITTEN_OFF',
    'UNVERIFIED',
    'REFUND_PENDING',
    'PARTIAL'
);

CREATE TYPE public.checkouts_status_enum AS ENUM (
    'INSPECTED',
    'SETTLED',
    'VOID'
);

CREATE TYPE public.deposit_transactions_method_enum AS ENUM (
    'CASH',
    'WECHAT',
    'ALIPAY',
    'BANK_TRANSFER',
    'OTHER',
    'DEPOSIT_DEDUCT'
);

CREATE TYPE public.deposit_transactions_type_enum AS ENUM (
    'CHARGE',
    'REFUND',
    'DEDUCT'
);

CREATE TYPE public.deposits_status_enum AS ENUM (
    'UNPAID',
    'PARTIAL',
    'PAID',
    'REFUNDED',
    'DEDUCTED'
);

CREATE TYPE public.deposits_type_enum AS ENUM (
    'ROOM',
    'KEY'
);

CREATE TYPE public.disbursements_method_enum AS ENUM (
    'CASH',
    'WECHAT',
    'ALIPAY',
    'BANK_TRANSFER',
    'OTHER',
    'DEPOSIT_DEDUCT'
);

CREATE TYPE public.expense_items_category_enum AS ENUM (
    'RENT',
    'UTILITY',
    'OTHER',
    'DEPOSIT'
);

CREATE TYPE public.expenses_billkind_enum AS ENUM (
    'RENT',
    'UTILITY'
);

CREATE TYPE public.expenses_status_enum AS ENUM (
    'UNPAID',
    'PENDING',
    'PAID',
    'VOID',
    'REFUND_PENDING'
);

CREATE TYPE public.import_batches_kind_enum AS ENUM (
    'TENANT_HISTORY',
    'APARTMENT_MASTER_LEASE',
    'MIGRATION'
);

CREATE TYPE public.import_batches_status_enum AS ENUM (
    'PENDING',
    'COMPLETED',
    'FAILED'
);

CREATE TYPE public.landlord_deposit_transactions_method_enum AS ENUM (
    'CASH',
    'WECHAT',
    'ALIPAY',
    'BANK_TRANSFER',
    'OTHER',
    'DEPOSIT_DEDUCT'
);

CREATE TYPE public.landlord_deposit_transactions_type_enum AS ENUM (
    'PAY',
    'DEDUCT',
    'RECOVER'
);

CREATE TYPE public.landlord_deposits_status_enum AS ENUM (
    'UNPAID',
    'PARTIAL',
    'PAID',
    'REFUNDED',
    'DEDUCTED'
);

CREATE TYPE public.lease_contracts_side_enum AS ENUM (
    'TENANT',
    'LANDLORD'
);

CREATE TYPE public.lease_fees_type_enum AS ENUM (
    'MANAGEMENT',
    'SANITATION',
    'ELEVATOR',
    'PROPERTY',
    'NETWORK',
    'OTHER'
);

CREATE TYPE public.leases_rentcycle_enum AS ENUM (
    'MONTHLY',
    'QUARTERLY',
    'YEARLY'
);

CREATE TYPE public.leases_status_enum AS ENUM (
    'DRAFT',
    'ACTIVE',
    'TERMINATING',
    'TERMINATED',
    'EXPIRED',
    'RENEWED',
    'PENDING_PAYMENT',
    'TERMINATED_EARLY',
    'VOID',
    'RENEWING',
    'HANDED_OVER'
);

CREATE TYPE public.maintenance_work_orders_status_enum AS ENUM (
    'IN_PROGRESS',
    'PENDING_ACCEPTANCE',
    'COMPLETED'
);

CREATE TYPE public.maintenance_work_orders_type_enum AS ENUM (
    'REPAIR',
    'CLEANING',
    'RENOVATION'
);

CREATE TYPE public.master_lease_termination_task_steps_status_enum AS ENUM (
    'PENDING',
    'RUNNING',
    'SUCCEEDED',
    'FAILED',
    'SKIPPED'
);

CREATE TYPE public.master_lease_termination_task_steps_type_enum AS ENUM (
    'LEASE',
    'MASTER_LEASE'
);

CREATE TYPE public.master_lease_termination_tasks_status_enum AS ENUM (
    'PENDING',
    'RUNNING',
    'SUCCEEDED',
    'FAILED'
);

CREATE TYPE public.master_leases_rentcycle_enum AS ENUM (
    'MONTHLY',
    'QUARTERLY',
    'YEARLY'
);

CREATE TYPE public.master_leases_status_enum AS ENUM (
    'DRAFT',
    'ACTIVE',
    'EXPIRED',
    'RENEWED',
    'TERMINATING',
    'TERMINATED',
    'VOID'
);

CREATE TYPE public.meters_scope_enum AS ENUM (
    'ROOM',
    'APARTMENT'
);

CREATE TYPE public.meters_type_enum AS ENUM (
    'WATER',
    'POWER'
);

CREATE TYPE public.outbox_events_status_enum AS ENUM (
    'PENDING',
    'DISPATCHED',
    'FAILED'
);

CREATE TYPE public.payment_refunds_method_enum AS ENUM (
    'CASH',
    'WECHAT',
    'ALIPAY',
    'BANK_TRANSFER',
    'OTHER',
    'DEPOSIT_DEDUCT'
);

CREATE TYPE public.payments_method_enum AS ENUM (
    'CASH',
    'WECHAT',
    'ALIPAY',
    'BANK_TRANSFER',
    'OTHER',
    'DEPOSIT_DEDUCT'
);

CREATE TYPE public.rooms_status_enum AS ENUM (
    'PENDING_HANDOVER',
    'VACANT',
    'RESERVED',
    'OCCUPIED',
    'PREPARING',
    'EXITED',
    'RENOVATING',
    'PENDING_START'
);

CREATE TYPE public.settlements_status_enum AS ENUM (
    'PENDING',
    'SETTLED',
    'VOID'
);

CREATE TABLE public.apartments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying NOT NULL,
    address character varying NOT NULL,
    "currentMasterLeaseId" character varying,
    floors integer,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone,
    status public.apartments_status_enum DEFAULT 'PREPARING'::public.apartments_status_enum NOT NULL,
    code character varying
);

CREATE TABLE public.bill_audits (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "billId" uuid NOT NULL,
    action character varying NOT NULL,
    "operatorId" uuid,
    reason character varying NOT NULL,
    before jsonb NOT NULL,
    after jsonb NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.bill_refunds (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "billId" uuid NOT NULL,
    "auditId" uuid,
    "remainingAmount" numeric(12,2) NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.billing_attempts (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    side character varying NOT NULL,
    "targetId" uuid NOT NULL,
    "throughDate" date NOT NULL,
    "generatedIds" text[] DEFAULT '{}'::text[] NOT NULL,
    error character varying,
    "resolvedAt" timestamp with time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.bills (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "leaseId" uuid NOT NULL,
    "billingDate" date NOT NULL,
    "dueDate" date,
    status public.bills_status_enum DEFAULT 'UNPAID'::public.bills_status_enum NOT NULL,
    source public.bills_source_enum DEFAULT 'PERIODIC'::public.bills_source_enum NOT NULL,
    "totalAmount" numeric(12,2),
    "paidAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone,
    "openingPaidAmount" numeric(12,2) DEFAULT 0 NOT NULL,
    "openingReductionAmount" numeric(12,2) DEFAULT 0 NOT NULL,
    "importBatchId" character varying,
    "historicalRef" character varying,
    "confirmedAmount" numeric(12,2),
    revision integer DEFAULT 0 NOT NULL,
    name character varying NOT NULL,
    ref character varying NOT NULL,
    "periodStart" date NOT NULL,
    category public.bills_category_enum NOT NULL,
    confirmation public.bills_confirmation_enum DEFAULT 'CONFIRMED'::public.bills_confirmation_enum NOT NULL,
    "confirmationReason" character varying,
    "billingCycleStart" date NOT NULL,
    "periodEnd" date NOT NULL,
    "adjustmentCheckoutId" uuid,
    "adjustsBillId" uuid,
    "settlementOffsetAmount" numeric(12,2) DEFAULT 0 NOT NULL,
    "adjustmentType" character varying,
    "amountLockedAt" timestamp with time zone,
    "meterType" meters_type_enum,
    "supersededByCheckout" boolean NOT NULL DEFAULT false,
    "depositType" deposits_type_enum
);

CREATE TABLE public.bookings (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "contactName" character varying(100),
    phone character varying(40),
    note text,
    "closedAt" timestamp with time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.cash_request_ids (
    "requestId" uuid NOT NULL,
    kind character varying NOT NULL,
    "targetId" character varying NOT NULL,
    "paidAt" timestamp with time zone,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.checkouts (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "leaseId" uuid,
    "masterLeaseId" uuid,
    status public.checkouts_status_enum NOT NULL,
    "inspectionNote" text,
    "damageDeduction" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "terminateDate" date,
    "finalWaterReading" numeric(12,2),
    "finalPowerReading" numeric(12,2),
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "terminationReason" character varying,
    "extraFees" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "returnedKeyCount" integer,
    "keyRefundAmount" numeric(12,2),
    "settlementBillIds" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    "depositBillSnapshots" jsonb NOT NULL DEFAULT '[]'
);

CREATE TABLE public.deposit_transactions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "depositId" uuid NOT NULL,
    type public.deposit_transactions_type_enum NOT NULL,
    amount numeric(12,2) NOT NULL,
    method public.deposit_transactions_method_enum,
    "operatorId" character varying,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "checkoutId" uuid,
    "paymentId" uuid
);

CREATE TABLE public.deposits (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "leaseId" uuid NOT NULL,
    "billId" character varying,
    type public.deposits_type_enum NOT NULL,
    amount numeric(12,2) NOT NULL,
    "paidAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "refundedAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "deductedAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    status public.deposits_status_enum DEFAULT 'UNPAID'::public.deposits_status_enum NOT NULL,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone
);

CREATE TABLE public.disbursements (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "expenseId" uuid NOT NULL,
    "paidById" uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    method public.disbursements_method_enum NOT NULL,
    "paidAt" timestamp with time zone NOT NULL,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "reversalOfId" uuid,
    "reversedAt" timestamp with time zone,
    "reversedById" uuid,
    "requestId" uuid
);

CREATE TABLE public.expense_audits (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "expenseId" uuid NOT NULL,
    "operatorId" uuid,
    action character varying NOT NULL,
    reason character varying NOT NULL,
    before jsonb NOT NULL,
    after jsonb NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.expense_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "expenseId" uuid NOT NULL,
    category public.expense_items_category_enum NOT NULL,
    name character varying NOT NULL,
    amount numeric(12,2) NOT NULL,
    "periodStart" date NOT NULL,
    "periodEnd" date NOT NULL,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone
);

CREATE TABLE public.expenses (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "masterLeaseId" uuid,
    "billingDate" date NOT NULL,
    "dueDate" date NOT NULL,
    status public.expenses_status_enum DEFAULT 'UNPAID'::public.expenses_status_enum NOT NULL,
    "totalAmount" numeric(12,2) NOT NULL,
    "paidAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone,
    source character varying DEFAULT 'CONTRACT'::character varying NOT NULL,
    "apartmentId" uuid,
    payee character varying,
    "expenseCategory" character varying,
    "occurredDate" date,
    voucher character varying,
    "recordedById" uuid,
    revision integer DEFAULT 0 NOT NULL,
    "billKind" public.expenses_billkind_enum,
    "periodStart" date NOT NULL,
    "openingPaidAmount" numeric(12,2) DEFAULT 0 NOT NULL,
    "expenseType" character varying,
    CONSTRAINT "CHK_expense_source" CHECK (((((source)::text = 'CONTRACT'::text) AND ("masterLeaseId" IS NOT NULL)) OR (((source)::text = 'MANUAL'::text) AND ("apartmentId" IS NOT NULL) AND ("expenseCategory" IS NOT NULL) AND ("occurredDate" IS NOT NULL)) OR (((source)::text = 'DEPOSIT'::text) AND ("masterLeaseId" IS NOT NULL))))
);

CREATE TABLE public.fee_types (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone
);

CREATE TABLE public.import_batches (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    status public.import_batches_status_enum DEFAULT 'PENDING'::public.import_batches_status_enum NOT NULL,
    "totalRows" integer DEFAULT 0 NOT NULL,
    "failedRows" integer DEFAULT 0 NOT NULL,
    errors jsonb,
    "operatorId" character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    warnings jsonb,
    "fileName" varchar NOT NULL,
    rows jsonb,
    result jsonb,
    kind public.import_batches_kind_enum DEFAULT 'TENANT_HISTORY'::public.import_batches_kind_enum NOT NULL
);

CREATE TABLE public.investment_scenarios (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying NOT NULL,
    "holdingYears" integer DEFAULT 5 NOT NULL,
    "rentFreeMonths" integer DEFAULT 0 NOT NULL,
    deposit numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "transferFee" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "renovationCost" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "otherCost" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "roomCount" integer DEFAULT 0 NOT NULL,
    "unitRent" numeric(10,2) DEFAULT '0'::numeric NOT NULL,
    occupancy numeric(5,2) DEFAULT '0'::numeric NOT NULL,
    "revenueGrowth" numeric(5,2) DEFAULT '0'::numeric NOT NULL,
    "revenueGrowthStep" integer DEFAULT 1 NOT NULL,
    "otherIncome" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "landlordRent" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "landlordGrowth" numeric(5,2) DEFAULT '0'::numeric NOT NULL,
    "landlordGrowthStep" integer DEFAULT 1 NOT NULL,
    "monthlyOpCost" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "opCostRate" numeric(5,2) DEFAULT '0'::numeric NOT NULL,
    "loanAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "loanRate" numeric(5,2) DEFAULT '0'::numeric NOT NULL,
    "loanYears" integer DEFAULT 0 NOT NULL,
    "repayMethod" character varying DEFAULT '等额本息'::character varying NOT NULL,
    "exitPrice" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "exitCostRate" numeric(5,2) DEFAULT '0'::numeric NOT NULL,
    "depositRefundable" boolean DEFAULT true NOT NULL,
    "discountRate" numeric(5,2) DEFAULT '0'::numeric NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone
);

CREATE TABLE public.key_records (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "leaseId" uuid NOT NULL,
    action character varying NOT NULL,
    quantity integer NOT NULL,
    amount numeric(12,2) NOT NULL,
    method character varying,
    "depositId" uuid,
    "billId" uuid,
    "checkoutId" uuid,
    "operatorId" uuid,
    note character varying,
    "reversedAt" timestamp without time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT key_records_action_check CHECK (((action)::text = ANY ((ARRAY['ISSUE'::character varying, 'RETURN'::character varying])::text[]))),
    CONSTRAINT key_records_amount_check CHECK ((amount >= (0)::numeric)),
    CONSTRAINT key_records_quantity_check CHECK ((quantity >= 0))
);

CREATE TABLE public.landlord_deposit_transactions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "landlordDepositId" uuid NOT NULL,
    type public.landlord_deposit_transactions_type_enum NOT NULL,
    amount numeric(12,2) NOT NULL,
    method public.landlord_deposit_transactions_method_enum,
    "paidAt" timestamp with time zone NOT NULL,
    "operatorId" character varying,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "disbursementId" uuid
);

CREATE TABLE public.landlord_deposits (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "masterLeaseId" uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    "paidAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "deductedAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "refundedAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    status public.landlord_deposits_status_enum DEFAULT 'UNPAID'::public.landlord_deposits_status_enum NOT NULL,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.landlords (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying NOT NULL,
    phone character varying,
    "idNumber" character varying,
    "bankAccount" character varying,
    "bankName" character varying,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone,
    CONSTRAINT "CHK_landlords_phone_nonblank" CHECK ("phone" !~ '^[[:space:]]*$'),
    CONSTRAINT "CHK_landlords_idNumber_nonblank" CHECK ("idNumber" !~ '^[[:space:]]*$'),
    CONSTRAINT "CHK_landlords_bankAccount_nonblank" CHECK ("bankAccount" !~ '^[[:space:]]*$'),
    CONSTRAINT "CHK_landlords_bankName_nonblank" CHECK ("bankName" !~ '^[[:space:]]*$'),
    CONSTRAINT "CHK_landlords_note_nonblank" CHECK ("note" !~ '^[[:space:]]*$')
);

CREATE TABLE public.lease_amendments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "leaseId" uuid NOT NULL,
    before jsonb NOT NULL,
    after jsonb NOT NULL,
    "operatorId" uuid NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.lease_charges (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "leaseId" uuid NOT NULL,
    name character varying NOT NULL,
    "monthlyAmount" numeric(12,2) NOT NULL,
    "startDate" date NOT NULL,
    "stopDate" date,
    "nextMonth" integer NOT NULL,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT "lease_charges_monthlyAmount_check" CHECK (("monthlyAmount" > (0)::numeric))
);

CREATE TABLE public.lease_contracts (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "leaseId" uuid NOT NULL,
    side public.lease_contracts_side_enum NOT NULL,
    "originalName" character varying NOT NULL,
    "contentType" character varying NOT NULL,
    size integer NOT NULL,
    data bytea NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.lease_fees (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "leaseId" uuid NOT NULL,
    type public.lease_fees_type_enum,
    name character varying NOT NULL,
    amount numeric(10,2) NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone,
    "feeTypeId" uuid
);

CREATE TABLE public.leases (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "roomId" uuid NOT NULL,
    "tenantId" uuid NOT NULL,
    "startDate" date NOT NULL,
    "endDate" date,
    "rentAmount" numeric(12,2) NOT NULL,
    "rentCycle" public.leases_rentcycle_enum DEFAULT 'MONTHLY'::public.leases_rentcycle_enum NOT NULL,
    "depositAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "waterUnitPrice" numeric(10,2) NOT NULL,
    "powerUnitPrice" numeric(10,2) NOT NULL,
    status public.leases_status_enum DEFAULT 'DRAFT'::public.leases_status_enum NOT NULL,
    "terminatedAt" timestamp with time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone,
    note character varying,
    "originalEndDate" date,
    "autoRenew" boolean DEFAULT true NOT NULL,
    "autoRenewedAt" timestamp with time zone,
    "importHandover" jsonb,
    "nextBillingDate" date,
    ref character varying NOT NULL,
    "masterLeaseId" uuid NOT NULL,
    "paymentDay" integer DEFAULT 1 NOT NULL,
    "reservedUntil" timestamp with time zone,
    "signedEndDate" date,
    "checkoutPlan" jsonb
);

CREATE TABLE public.maintenance_work_orders (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "apartmentId" uuid NOT NULL,
    type public.maintenance_work_orders_type_enum NOT NULL,
    description text NOT NULL,
    assignee character varying,
    status public.maintenance_work_orders_status_enum DEFAULT 'IN_PROGRESS'::public.maintenance_work_orders_status_enum NOT NULL,
    cost numeric(12,2),
    "expenseId" uuid,
    "createdById" uuid NOT NULL,
    "completedAt" timestamp with time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "assigneeId" uuid,
    "affectsRental" boolean DEFAULT false,
    "expectedCompletionAt" timestamp with time zone DEFAULT (now() + '7 days'::interval),
    "acceptedById" uuid,
    "acceptedAt" timestamp with time zone,
    CONSTRAINT chk_work_order_cost CHECK ((cost IS NULL OR cost>=0) AND (status='IN_PROGRESS' OR cost IS NOT NULL))
);

CREATE TABLE public.master_lease_termination_task_steps (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "taskId" uuid NOT NULL,
    "stepKey" character varying NOT NULL,
    "stepType" public.master_lease_termination_task_steps_type_enum NOT NULL,
    "leaseId" uuid,
    "roomNo" character varying,
    status public.master_lease_termination_task_steps_status_enum DEFAULT 'PENDING'::public.master_lease_termination_task_steps_status_enum NOT NULL,
    "checkoutId" uuid,
    error text,
    "startedAt" timestamp with time zone,
    "completedAt" timestamp with time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.master_lease_termination_tasks (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "masterLeaseId" uuid NOT NULL,
    status public.master_lease_termination_tasks_status_enum DEFAULT 'PENDING'::public.master_lease_termination_tasks_status_enum NOT NULL,
    "currentStep" character varying,
    request jsonb NOT NULL,
    "operatorId" uuid NOT NULL,
    error text,
    "startedAt" timestamp with time zone,
    "completedAt" timestamp with time zone,
    "checkoutId" uuid,
    "settlementId" uuid,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.master_leases (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "apartmentId" uuid NOT NULL,
    "landlordId" uuid NOT NULL,
    "rentAmount" numeric(12,2) NOT NULL,
    "rentCycle" public.master_leases_rentcycle_enum DEFAULT 'MONTHLY'::public.master_leases_rentcycle_enum NOT NULL,
    "depositAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "rentStartDate" date,
    escalations jsonb DEFAULT '[]'::jsonb NOT NULL,
    "startDate" date NOT NULL,
    "endDate" date NOT NULL,
    status public.master_leases_status_enum DEFAULT 'ACTIVE'::public.master_leases_status_enum NOT NULL,
    "terminatedAt" timestamp with time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone,
    "deliveryDate" date,
    "deliveredAt" timestamp with time zone,
    "nextBillingDate" date,
    "billingFromDate" date,
    "paymentDay" integer DEFAULT 1 NOT NULL,
    "isTerminating" boolean DEFAULT false NOT NULL
);

CREATE TABLE public.meter_readings (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "meterId" uuid NOT NULL,
    "leaseId" uuid,
    "masterLeaseId" character varying,
    month date NOT NULL,
    value numeric(12,2) NOT NULL,
    "usageOffset" numeric(16,2) DEFAULT 0 NOT NULL,
    transition jsonb,
    note character varying,
    "correctedAt" timestamp with time zone,
    "correctedById" uuid,
    "correctionNote" character varying,
    "previousValue" numeric(12,2),
    "previousMonth" date,
    "deletedAt" timestamp without time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.meters (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    scope public.meters_scope_enum NOT NULL,
    type public.meters_type_enum NOT NULL,
    "roomId" uuid,
    "apartmentId" uuid,
    code character varying NOT NULL,
    multiplier numeric(10,3) DEFAULT '1'::numeric NOT NULL,
    "initialValue" numeric(12,2),
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone
);

CREATE TABLE public.operation_audits (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    action character varying(100) NOT NULL,
    outcome character varying(20) DEFAULT 'SUCCESS'::character varying NOT NULL,
    "actorId" uuid,
    "targetType" character varying(50),
    "targetId" character varying(100),
    details jsonb,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.outbox_events (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "eventType" character varying NOT NULL,
    "aggregateType" character varying NOT NULL,
    "aggregateId" character varying NOT NULL,
    payload jsonb NOT NULL,
    status public.outbox_events_status_enum DEFAULT 'PENDING'::public.outbox_events_status_enum NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    "dispatchedAt" timestamp with time zone,
    "lastError" text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.payment_allocations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "paymentId" uuid NOT NULL,
    "billId" uuid NOT NULL,
    "refundId" uuid,
    amount numeric(12,2) NOT NULL,
    "discountAmount" numeric(12,2) DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.payment_refunds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "paymentId" uuid NOT NULL,
    "requestId" uuid NOT NULL,
    "recordedById" uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    method public.payment_refunds_method_enum NOT NULL,
    "refundedAt" timestamp with time zone NOT NULL,
    note character varying,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "CK_payment_refunds_amount_positive" CHECK ((amount > (0)::numeric))
);

CREATE TABLE public.payments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "billId" uuid,
    "recordedById" uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    "discountAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    method public.payments_method_enum NOT NULL,
    "paidAt" timestamp with time zone NOT NULL,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "reversalOfId" uuid,
    "reversedAt" timestamp with time zone,
    "reversedById" uuid,
    "requestId" uuid,
    "refundId" uuid,
    "leaseId" uuid NOT NULL,
    "transactionId" character varying(128),
    "unallocatedAmount" numeric(12,2) DEFAULT 0 NOT NULL
);

CREATE TABLE public.role_permission_history (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "roleId" uuid NOT NULL,
    "operatorId" uuid,
    before text[] NOT NULL,
    after text[] NOT NULL,
    reason character varying NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.roles (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    code character varying NOT NULL,
    name character varying NOT NULL,
    description character varying,
    permissions text[] NOT NULL,
    system boolean DEFAULT false NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.rooms (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "apartmentId" uuid NOT NULL,
    "roomNo" character varying NOT NULL,
    floor integer,
    area numeric(10,2),
    furnishings text[] DEFAULT '{}'::text[] NOT NULL,
    status public.rooms_status_enum DEFAULT 'VACANT'::public.rooms_status_enum NOT NULL,
    "targetRent" numeric(12,2),
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone,
    "importBatchId" character varying,
    "managedAt" timestamp with time zone,
    "vacantSince" timestamp with time zone,
    "reservedUntil" timestamp with time zone,
    "shareRatio" numeric(10,6) DEFAULT 1 NOT NULL,
    "bedroomCount" integer,
    "bathroomCount" integer,
    "livingRoomCount" integer,
    CONSTRAINT "CHK_rooms_non_negative_counts" CHECK ((("bedroomCount" >= 0) AND ("bathroomCount" >= 0) AND ("livingRoomCount" >= 0)))
);

CREATE TABLE public.settlements (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "checkoutId" uuid NOT NULL,
    "leaseId" character varying,
    "masterLeaseId" character varying,
    "unpaidAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "utilityAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "damageAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "depositAppliedAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "depositReturnedAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "outstandingAmount" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    status public.settlements_status_enum DEFAULT 'PENDING'::public.settlements_status_enum NOT NULL,
    "voidedAt" timestamp with time zone,
    "voidReason" text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "terminationReason" character varying,
    "isEarly" boolean,
    "tenantPenaltyAmount" numeric(12,2) DEFAULT 0 NOT NULL,
    "landlordCompensationAmount" numeric(12,2) DEFAULT 0 NOT NULL,
    "rentSettlementMode" character varying,
    "dailyRent" numeric(12,2),
    "dailyRentStartDate" date,
    "dailyRentDays" integer DEFAULT 0 NOT NULL,
    "rentAdjustmentAmount" numeric(12,2) DEFAULT 0 NOT NULL,
    "settlementNetAmount" numeric(12,2) DEFAULT 0 NOT NULL,
    "signedEndDate" date,
    "liabilityEndDate" date
);

CREATE TABLE public.system_state (
    key character varying(50) NOT NULL,
    initialized boolean DEFAULT false NOT NULL,
    "organizationName" character varying(100),
    "initializedAt" timestamp with time zone,
    "initializedBy" uuid,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "billingLeadDays" integer DEFAULT 7 NOT NULL,
    "meterReadingReminderDays" integer DEFAULT 7 NOT NULL,
    "skipWorkOrderAcceptance" boolean DEFAULT false
);

CREATE TABLE public.tenants (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying,
    phone character varying,
    "idNumber" character varying,
    note character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "deletedAt" timestamp without time zone,
    "profileStatus" varchar NOT NULL DEFAULT 'COMPLETE' CHECK ("profileStatus" IN ('PENDING','COMPLETE')),
    "importBatchId" character varying,
    "managedAt" timestamp with time zone,
    "emergencyContact" character varying,
    CONSTRAINT "CHK_tenants_name_nonblank" CHECK ("name" !~ '^[[:space:]]*$'),
    CONSTRAINT "CHK_tenants_phone_nonblank" CHECK ("phone" !~ '^[[:space:]]*$'),
    CONSTRAINT "CHK_tenants_idNumber_nonblank" CHECK ("idNumber" !~ '^[[:space:]]*$'),
    CONSTRAINT "CHK_tenants_emergencyContact_nonblank" CHECK ("emergencyContact" !~ '^[[:space:]]*$'),
    CONSTRAINT "CHK_tenants_note_nonblank" CHECK ("note" !~ '^[[:space:]]*$'),
    CONSTRAINT "CHK_tenant_profile_fields" CHECK (("profileStatus"='COMPLETE')=(name IS NOT NULL AND phone IS NOT NULL))
);

CREATE TABLE public.users (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    phone character varying,
    account character varying NOT NULL,
    username character varying NOT NULL,
    "passwordHash" character varying NOT NULL,
    "roleId" uuid,
    "passwordChangedAt" timestamp with time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "disabledAt" timestamp with time zone
);

CREATE TABLE public.work_order_rooms (
    "workOrderId" uuid NOT NULL,
    "roomId" uuid NOT NULL
);

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT "PK_0368a2d7c215f2d0458a54933f2" PRIMARY KEY (id);

ALTER TABLE ONLY public.meters
    ADD CONSTRAINT "PK_0a71b52dbb545fa36efaf070583" PRIMARY KEY (id);

ALTER TABLE ONLY public.fee_types
    ADD CONSTRAINT "PK_13c213789b6c9fc376303db1fb9" PRIMARY KEY (id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT "PK_197ab7af18c93fbb0c9b28b4a59" PRIMARY KEY (id);

ALTER TABLE ONLY public.leases
    ADD CONSTRAINT "PK_2668e338ab2d27079170ea55ea2" PRIMARY KEY (id);

ALTER TABLE ONLY public.disbursements
    ADD CONSTRAINT "PK_2f9ea0e5b8382113aaa3e51cdfa" PRIMARY KEY (id);

ALTER TABLE ONLY public.deposit_transactions
    ADD CONSTRAINT "PK_40b622c6ce8f9887736b0fdb420" PRIMARY KEY (id);

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT "PK_53be67a04681c66b87ee27c9321" PRIMARY KEY (id);

ALTER TABLE ONLY public.checkouts
    ADD CONSTRAINT "PK_5800730d89f4137fc18770e4d4d" PRIMARY KEY (id);

ALTER TABLE ONLY public.landlord_deposits
    ADD CONSTRAINT "PK_5ac9a559f26ec9e49106bf88b45" PRIMARY KEY (id);

ALTER TABLE ONLY public.settlements
    ADD CONSTRAINT "PK_5f523ce152b84e818bff9467aab" PRIMARY KEY (id);

ALTER TABLE ONLY public.outbox_events
    ADD CONSTRAINT "PK_6689a16c00d09b8089f6237f1d2" PRIMARY KEY (id);

ALTER TABLE ONLY public.landlords
    ADD CONSTRAINT "PK_6d4f2822376966a2c9fe612b66a" PRIMARY KEY (id);

ALTER TABLE ONLY public.expense_items
    ADD CONSTRAINT "PK_6fd381fa4fa54678572a7aa534d" PRIMARY KEY (id);

ALTER TABLE ONLY public.lease_fees
    ADD CONSTRAINT "PK_7ec1ec323415db9b75b8952ae15" PRIMARY KEY (id);

ALTER TABLE ONLY public.landlord_deposit_transactions
    ADD CONSTRAINT "PK_8183a9a658dfe29e13a0c5f3e30" PRIMARY KEY (id);

ALTER TABLE ONLY public.master_leases
    ADD CONSTRAINT "PK_876de5d1968cddbaf8cd78ec327" PRIMARY KEY (id);

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT "PK_94c3ceb17e3140abc9282c20610" PRIMARY KEY (id);

ALTER TABLE ONLY public.investment_scenarios
    ADD CONSTRAINT "PK_99086e5e8cbf11c5a2da3802cab" PRIMARY KEY (id);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY (id);

ALTER TABLE ONLY public.bills
    ADD CONSTRAINT "PK_a56215dfcb525755ec832cc80b7" PRIMARY KEY (id);

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT "PK_c1433d71a4838793a49dcad46ab" PRIMARY KEY (id);

ALTER TABLE ONLY public.meter_readings
    ADD CONSTRAINT "PK_e1a17bbc8bfc32c9d70adc7c2bc" PRIMARY KEY (id);

ALTER TABLE ONLY public.deposits
    ADD CONSTRAINT "PK_f49ba0cd446eaf7abb4953385d9" PRIMARY KEY (id);

ALTER TABLE ONLY public.apartments
    ADD CONSTRAINT "PK_f6058e85d6d715dbe22b72fe722" PRIMARY KEY (id);

ALTER TABLE ONLY public.lease_amendments
    ADD CONSTRAINT "PK_lease_amendments" PRIMARY KEY (id);

ALTER TABLE ONLY public.lease_contracts
    ADD CONSTRAINT "PK_lease_contracts" PRIMARY KEY (id);

ALTER TABLE ONLY public.master_lease_termination_task_steps
    ADD CONSTRAINT "PK_master_lease_termination_task_steps" PRIMARY KEY (id);

ALTER TABLE ONLY public.master_lease_termination_tasks
    ADD CONSTRAINT "PK_master_lease_termination_tasks" PRIMARY KEY (id);

ALTER TABLE ONLY public.operation_audits
    ADD CONSTRAINT "PK_operation_audits" PRIMARY KEY (id);

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT "PK_payment_allocations" PRIMARY KEY (id);

ALTER TABLE ONLY public.payment_refunds
    ADD CONSTRAINT "PK_payment_refunds" PRIMARY KEY (id);

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT "UQ_3576643c6b3129a4828090b1f38" UNIQUE ("apartmentId", "roomNo");

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_account_key UNIQUE (account);

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT "UQ_f6d54f95c31b73fb1bdd8e91d0c" UNIQUE (code);

ALTER TABLE ONLY public.bill_audits
    ADD CONSTRAINT bill_audits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.bill_refunds
    ADD CONSTRAINT bill_refunds_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.billing_attempts
    ADD CONSTRAINT billing_attempts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cash_request_ids
    ADD CONSTRAINT cash_request_ids_pkey PRIMARY KEY ("requestId");

ALTER TABLE ONLY public.expense_audits
    ADD CONSTRAINT expense_audits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.import_batches
    ADD CONSTRAINT import_batches_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.key_records
    ADD CONSTRAINT key_records_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.lease_charges
    ADD CONSTRAINT lease_charges_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.maintenance_work_orders
    ADD CONSTRAINT maintenance_work_orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.role_permission_history
    ADD CONSTRAINT role_permission_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_state
    ADD CONSTRAINT system_state_pkey PRIMARY KEY (key);

ALTER TABLE ONLY public.work_order_rooms
    ADD CONSTRAINT work_order_rooms_pkey PRIMARY KEY ("workOrderId", "roomId");

CREATE INDEX "IDX_16dd5debea3317e4bcf8e3d46f" ON public.landlord_deposit_transactions USING btree ("landlordDepositId", "paidAt");

CREATE INDEX "IDX_1e8b7db9d8b656c9bf15d27dd3" ON public.deposit_transactions USING btree ("depositId", "createdAt");

CREATE INDEX "IDX_2f989091d9e5e4191652039e7a" ON public.expenses USING btree ("masterLeaseId", "billingDate");

CREATE INDEX "IDX_80e55cfa5110e4d299b3a8b950" ON public.payments USING btree ("billId", "paidAt");

CREATE INDEX "IDX_88c3a570b7ffc6cdeb17fad6a4" ON public.disbursements USING btree ("expenseId", "paidAt");

CREATE INDEX "IDX_a983ca92dd5c9f567b4b9553cb" ON public.leases USING btree ("roomId", status);

CREATE INDEX "IDX_bill_audits_bill_created" ON public.bill_audits USING btree ("billId", "createdAt");

CREATE INDEX "IDX_billing_attempt_pending" ON public.billing_attempts USING btree (side, "resolvedAt");

CREATE INDEX "IDX_d5ed0f148fe808a95156615976" ON public.bills USING btree ("leaseId", "billingDate");

CREATE INDEX "IDX_disbursement_request" ON public.disbursements USING btree ("requestId");

CREATE INDEX "IDX_e10d0e4896a0f24c546f88b84f" ON public.outbox_events USING btree (status, "createdAt");

CREATE INDEX "IDX_lease_amendments_lease_created" ON public.lease_amendments USING btree ("leaseId", "createdAt" DESC);

CREATE INDEX "IDX_lease_contracts_lease_side" ON public.lease_contracts USING btree ("leaseId", side);

CREATE UNIQUE INDEX "IDX_master_lease_termination_steps_task_key" ON public.master_lease_termination_task_steps USING btree ("taskId", "stepKey");

CREATE UNIQUE INDEX "IDX_master_lease_termination_tasks_active" ON public.master_lease_termination_tasks USING btree ("masterLeaseId") WHERE (status = ANY (ARRAY['PENDING'::public.master_lease_termination_tasks_status_enum, 'RUNNING'::public.master_lease_termination_tasks_status_enum]));

CREATE UNIQUE INDEX "IDX_master_leases_apartment_occupying" ON public.master_leases USING btree ("apartmentId") WHERE ((status = 'ACTIVE'::public.master_leases_status_enum) OR ("isTerminating" = true));

CREATE INDEX "IDX_meter_readings_lease_month" ON public.meter_readings USING btree ("leaseId", month);

CREATE INDEX "IDX_operation_audits_action" ON public.operation_audits USING btree (action);

CREATE INDEX "IDX_operation_audits_actorId" ON public.operation_audits USING btree ("actorId");

CREATE INDEX "IDX_operation_audits_createdAt" ON public.operation_audits USING btree ("createdAt");

CREATE INDEX "IDX_payment_allocation_bill_date" ON public.payment_allocations USING btree ("billId", "createdAt");

CREATE INDEX "IDX_payment_allocation_payment_date" ON public.payment_allocations USING btree ("paymentId", "createdAt");

CREATE INDEX "IDX_payment_lease_paid_at" ON public.payments USING btree ("leaseId", "paidAt");

CREATE INDEX "IDX_payment_refund_payment_date" ON public.payment_refunds USING btree ("paymentId", "refundedAt");

CREATE INDEX "IDX_payment_request" ON public.payments USING btree ("requestId");

CREATE UNIQUE INDEX "UQ_bill_refunds_bill" ON public.bill_refunds USING btree ("billId");

CREATE UNIQUE INDEX "UQ_checkout_rent_adjustment" ON public.bills USING btree ("adjustmentCheckoutId", "adjustsBillId") WHERE (("adjustmentCheckoutId" IS NOT NULL) AND ("deletedAt" IS NULL));

CREATE INDEX idx_bills_adjusts_bill ON public.bills USING btree ("adjustsBillId");

CREATE INDEX "key_records_leaseId_createdAt_idx" ON public.key_records USING btree ("leaseId", "createdAt");

CREATE INDEX "lease_charges_leaseId_idx" ON public.lease_charges USING btree ("leaseId");

CREATE UNIQUE INDEX uq_apartments_code ON public.apartments USING btree (code) WHERE ((code IS NOT NULL) AND ("deletedAt" IS NULL));

CREATE UNIQUE INDEX uq_automatic_receivable ON bills ("leaseId","billingCycleStart",category,name) WHERE source IN ('INITIAL','PERIODIC') AND status <> 'VOID' AND "deletedAt" IS NULL AND "meterType" IS NULL;
      CREATE UNIQUE INDEX uq_metered_period ON bills ("leaseId","billingCycleStart","meterType") WHERE source IN ('INITIAL','PERIODIC') AND status <> 'VOID' AND "deletedAt" IS NULL AND "meterType" IS NOT NULL;

CREATE UNIQUE INDEX uq_bills_ref ON public.bills USING btree (ref) WHERE ("deletedAt" IS NULL);

CREATE UNIQUE INDEX uq_disbursements_reversal_of ON public.disbursements USING btree ("reversalOfId");

CREATE UNIQUE INDEX uq_fee_types_name ON public.fee_types USING btree (name) WHERE ("deletedAt" IS NULL);

CREATE UNIQUE INDEX uq_leases_ref ON public.leases USING btree (ref) WHERE ("deletedAt" IS NULL);

CREATE UNIQUE INDEX uq_leases_room_active ON public.leases USING btree ("roomId") WHERE (status = ANY (ARRAY['PENDING_PAYMENT'::public.leases_status_enum, 'ACTIVE'::public.leases_status_enum, 'RENEWING'::public.leases_status_enum, 'EXPIRED'::public.leases_status_enum, 'TERMINATING'::public.leases_status_enum]));

CREATE UNIQUE INDEX uq_meters_apartment_type ON public.meters USING btree (scope, type, "apartmentId") WHERE ((scope = 'APARTMENT'::public.meters_scope_enum) AND ("deletedAt" IS NULL));

CREATE UNIQUE INDEX uq_meters_room_type ON public.meters USING btree (scope, type, "roomId") WHERE ((scope = 'ROOM'::public.meters_scope_enum) AND ("deletedAt" IS NULL));

CREATE UNIQUE INDEX uq_payment_refunds_request ON public.payment_refunds USING btree ("requestId");

CREATE UNIQUE INDEX uq_payments_reversal_of ON public.payments USING btree ("reversalOfId");

CREATE UNIQUE INDEX uq_payments_transaction ON public.payments USING btree ("transactionId") WHERE ("transactionId" IS NOT NULL);

CREATE UNIQUE INDEX uq_readings_lease_month ON public.meter_readings USING btree ("meterId", "leaseId", month) WHERE (("leaseId" IS NOT NULL) AND ("deletedAt" IS NULL));

CREATE UNIQUE INDEX uq_readings_master_month ON public.meter_readings USING btree ("meterId", "masterLeaseId", month) WHERE (("masterLeaseId" IS NOT NULL) AND ("deletedAt" IS NULL));

CREATE UNIQUE INDEX uq_readings_orphan_month ON public.meter_readings USING btree ("meterId", month) WHERE (("leaseId" IS NULL) AND ("masterLeaseId" IS NULL) AND ("deletedAt" IS NULL));

CREATE UNIQUE INDEX uq_room_deposit ON public.deposits USING btree ("leaseId") WHERE ((type = 'ROOM'::public.deposits_type_enum) AND ("deletedAt" IS NULL));

CREATE INDEX work_order_rooms_room_id ON public.work_order_rooms USING btree ("roomId");

CREATE INDEX work_orders_apartment_idx ON public.maintenance_work_orders USING btree ("apartmentId");

CREATE INDEX work_orders_created_idx ON public.maintenance_work_orders USING btree ("createdAt" DESC, id DESC);

CREATE INDEX work_orders_rental_impact ON public.maintenance_work_orders USING btree (status, "affectsRental") WHERE ("affectsRental" = true);

ALTER TABLE ONLY public.master_leases
    ADD CONSTRAINT "FK_0cb88bc43d436af3a6863d68cd9" FOREIGN KEY ("landlordId") REFERENCES public.landlords(id);

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT "FK_0ddda91fffca326911e878baabf" FOREIGN KEY ("apartmentId") REFERENCES public.apartments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.bills
    ADD CONSTRAINT "FK_15d1f9a07357b4b163934b0700b" FOREIGN KEY ("leaseId") REFERENCES public.leases(id);

ALTER TABLE ONLY public.leases
    ADD CONSTRAINT "FK_175030e58c0d1accdb888a431d8" FOREIGN KEY ("tenantId") REFERENCES public.tenants(id);

ALTER TABLE ONLY public.meters
    ADD CONSTRAINT "FK_234712e66af021402a27205d0a2" FOREIGN KEY ("apartmentId") REFERENCES public.apartments(id);

ALTER TABLE ONLY public.master_leases
    ADD CONSTRAINT "FK_2d87ba54e88ddd1512dd7e3a732" FOREIGN KEY ("apartmentId") REFERENCES public.apartments(id);

ALTER TABLE ONLY public.disbursements
    ADD CONSTRAINT "FK_3421a8beca1fa7095863142591c" FOREIGN KEY ("paidById") REFERENCES public.users(id);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT "FK_368e146b785b574f42ae9e53d5e" FOREIGN KEY ("roleId") REFERENCES public.roles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.leases
    ADD CONSTRAINT "FK_431e74d7fba742e33fe82009e83" FOREIGN KEY ("roomId") REFERENCES public.rooms(id);

ALTER TABLE ONLY public.expense_items
    ADD CONSTRAINT "FK_4ef0d3dc92b0892e7583570df13" FOREIGN KEY ("expenseId") REFERENCES public.expenses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.deposit_transactions
    ADD CONSTRAINT "FK_507d5a9546b69ae155074386c2e" FOREIGN KEY ("depositId") REFERENCES public.deposits(id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT "FK_566f88b54bf6a0f477b14e8daa5" FOREIGN KEY ("billId") REFERENCES public.bills(id);

ALTER TABLE ONLY public.landlord_deposits
    ADD CONSTRAINT "FK_56ccb38dd782e9f9aafd4fa97c8" FOREIGN KEY ("masterLeaseId") REFERENCES public.master_leases(id);

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT "FK_581329f3fb6afab9c7c45500b99" FOREIGN KEY ("billId") REFERENCES public.bills(id);

ALTER TABLE ONLY public.meter_readings
    ADD CONSTRAINT "FK_5f62031b7ba27927b17bbb146a0" FOREIGN KEY ("leaseId") REFERENCES public.leases(id);

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT "FK_6793a8f6f9ef0eab741455e7a39" FOREIGN KEY ("masterLeaseId") REFERENCES public.master_leases(id);

ALTER TABLE ONLY public.checkouts
    ADD CONSTRAINT "FK_67b5ed13359ecc2beb21a8b9853" FOREIGN KEY ("masterLeaseId") REFERENCES public.master_leases(id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT "FK_6fd182b885ee75c7e0ba258062e" FOREIGN KEY ("recordedById") REFERENCES public.users(id);

ALTER TABLE ONLY public.checkouts
    ADD CONSTRAINT "FK_731847f9396d1f68113186665c1" FOREIGN KEY ("leaseId") REFERENCES public.leases(id);

ALTER TABLE ONLY public.disbursements
    ADD CONSTRAINT "FK_76b5d819968b7f0f819ff5a6f50" FOREIGN KEY ("reversalOfId") REFERENCES public.disbursements(id);

ALTER TABLE ONLY public.meter_readings
    ADD CONSTRAINT "FK_7b38c2bbd133dd2ec81724eec11" FOREIGN KEY ("meterId") REFERENCES public.meters(id);

ALTER TABLE ONLY public.landlord_deposit_transactions
    ADD CONSTRAINT "FK_802e098b63faa60e3035820a547" FOREIGN KEY ("landlordDepositId") REFERENCES public.landlord_deposits(id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT "FK_a7ed00ace2d9d7f01ab62c4dfd5" FOREIGN KEY ("reversalOfId") REFERENCES public.payments(id);

ALTER TABLE ONLY public.disbursements
    ADD CONSTRAINT "FK_bb27b0595785aa80357824f733e" FOREIGN KEY ("expenseId") REFERENCES public.expenses(id);

ALTER TABLE ONLY public.lease_fees
    ADD CONSTRAINT "FK_be6e720414ad087aedc826779d3" FOREIGN KEY ("leaseId") REFERENCES public.leases(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.settlements
    ADD CONSTRAINT "FK_c3e94176395df213e5952836f3b" FOREIGN KEY ("checkoutId") REFERENCES public.checkouts(id);

ALTER TABLE ONLY public.deposits
    ADD CONSTRAINT "FK_ca71cc7c1463655c47efb0614c7" FOREIGN KEY ("leaseId") REFERENCES public.leases(id);

ALTER TABLE ONLY public.lease_fees
    ADD CONSTRAINT "FK_eff3276658d358398727cf7231c" FOREIGN KEY ("feeTypeId") REFERENCES public.fee_types(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT "FK_expense_apartment" FOREIGN KEY ("apartmentId") REFERENCES public.apartments(id);

ALTER TABLE ONLY public.meters
    ADD CONSTRAINT "FK_ffa3e616056d0a47ee2c0b4874f" FOREIGN KEY ("roomId") REFERENCES public.rooms(id);

ALTER TABLE ONLY public.lease_amendments
    ADD CONSTRAINT "FK_lease_amendments_lease" FOREIGN KEY ("leaseId") REFERENCES public.leases(id);

ALTER TABLE ONLY public.lease_contracts
    ADD CONSTRAINT "FK_lease_contracts_lease" FOREIGN KEY ("leaseId") REFERENCES public.leases(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.leases
    ADD CONSTRAINT "FK_leases_master_lease" FOREIGN KEY ("masterLeaseId") REFERENCES public.master_leases(id);

ALTER TABLE ONLY public.master_lease_termination_task_steps
    ADD CONSTRAINT "FK_master_lease_termination_steps_task" FOREIGN KEY ("taskId") REFERENCES public.master_lease_termination_tasks(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT "FK_payment_allocations_bill" FOREIGN KEY ("billId") REFERENCES public.bills(id);

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT "FK_payment_allocations_payment" FOREIGN KEY ("paymentId") REFERENCES public.payments(id);

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT "FK_payment_allocations_refund" FOREIGN KEY ("refundId") REFERENCES public.payment_refunds(id);

ALTER TABLE ONLY public.payment_refunds
    ADD CONSTRAINT "FK_payment_refunds_payment" FOREIGN KEY ("paymentId") REFERENCES public.payments(id);

ALTER TABLE ONLY public.payment_refunds
    ADD CONSTRAINT "FK_payment_refunds_recorded_by" FOREIGN KEY ("recordedById") REFERENCES public.users(id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT "FK_payments_lease" FOREIGN KEY ("leaseId") REFERENCES public.leases(id);

ALTER TABLE ONLY public.key_records
    ADD CONSTRAINT "key_records_billId_fkey" FOREIGN KEY ("billId") REFERENCES public.bills(id);

ALTER TABLE ONLY public.key_records
    ADD CONSTRAINT "key_records_depositId_fkey" FOREIGN KEY ("depositId") REFERENCES public.deposits(id);

ALTER TABLE ONLY public.key_records
    ADD CONSTRAINT "key_records_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES public.leases(id);

ALTER TABLE ONLY public.lease_charges
    ADD CONSTRAINT "lease_charges_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES public.leases(id);

ALTER TABLE ONLY public.maintenance_work_orders
    ADD CONSTRAINT "maintenance_work_orders_apartmentId_fkey" FOREIGN KEY ("apartmentId") REFERENCES public.apartments(id);

ALTER TABLE ONLY public.maintenance_work_orders
    ADD CONSTRAINT work_order_acceptor_fk FOREIGN KEY ("acceptedById") REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.maintenance_work_orders
    ADD CONSTRAINT work_order_assignee_fk FOREIGN KEY ("assigneeId") REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.work_order_rooms
    ADD CONSTRAINT "work_order_rooms_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES public.rooms(id);

ALTER TABLE ONLY public.work_order_rooms
    ADD CONSTRAINT "work_order_rooms_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES public.maintenance_work_orders(id) ON DELETE CASCADE;

ALTER TABLE bills ADD CONSTRAINT "CHK_bill_amount_confirmation" CHECK (
        (confirmation='CONFIRMED' AND "totalAmount" IS NOT NULL AND "confirmedAmount" IS NOT NULL) OR
        (confirmation<>'CONFIRMED' AND category='UTILITY' AND "meterType" IS NOT NULL AND "totalAmount" IS NULL AND "confirmedAmount" IS NULL)),
        ADD CONSTRAINT "CHK_bill_meter_type" CHECK (("meterType" IS NULL OR category='UTILITY') AND
          (category<>'UTILITY' OR source NOT IN ('INITIAL','PERIODIC') OR "meterType" IS NOT NULL));

CREATE UNIQUE INDEX uq_automatic_deposit ON bills ("leaseId","billingCycleStart","depositType") WHERE source IN ('INITIAL','PERIODIC') AND status <> 'VOID' AND "deletedAt" IS NULL AND "depositType" IS NOT NULL;

ALTER TABLE bills ADD CONSTRAINT "CHK_bill_checkout_superseded" CHECK (NOT "supersededByCheckout" OR (category='UTILITY' AND source IN ('INITIAL','PERIODIC') AND confirmation='CONFIRMED' AND "confirmedAmount"=0 AND "totalAmount"=0)),
        ADD CONSTRAINT "CHK_bill_deposit_type" CHECK ("depositType" IS NULL OR category='DEPOSIT');
CREATE TABLE utility_statements (
      "expenseId" uuid PRIMARY KEY REFERENCES expenses(id),
      kind varchar NOT NULL CHECK (kind IN ('WATER', 'POWER')),
      usage numeric(14,3) NOT NULL CHECK (usage >= 0),
      filename varchar NOT NULL, data bytea NOT NULL
    );

CREATE TABLE management_handovers (
      "masterLeaseId" uuid PRIMARY KEY REFERENCES master_leases(id), recipient text NOT NULL,
      note text CONSTRAINT "CHK_handover_note" CHECK (note IS NULL OR note ~ '[^[:space:]]'), "operatorId" uuid NOT NULL REFERENCES users(id), "handedOverAt" timestamptz NOT NULL, leases jsonb NOT NULL);
CREATE FUNCTION prevent_handed_over_billing() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE lease_status text;
      BEGIN
        IF TG_TABLE_NAME = 'bills' THEN
          SELECT status::text INTO lease_status FROM leases WHERE id = NEW."leaseId"::uuid FOR SHARE;
          IF lease_status = 'HANDED_OVER' THEN RAISE EXCEPTION '租约已交割，不能出账'; END IF;
        ELSIF NEW."masterLeaseId" IS NOT NULL THEN
          PERFORM id FROM master_leases WHERE id = NEW."masterLeaseId" FOR SHARE;
          IF EXISTS (SELECT 1 FROM management_handovers WHERE "masterLeaseId" = NEW."masterLeaseId")
          THEN RAISE EXCEPTION '拿房合同已交割，不能出账'; END IF;
        END IF;
        RETURN NEW;
      END; $$;
CREATE TRIGGER prevent_handed_over_billing BEFORE INSERT ON bills FOR EACH ROW EXECUTE FUNCTION prevent_handed_over_billing();
CREATE TRIGGER prevent_handed_over_billing BEFORE INSERT ON expenses FOR EACH ROW EXECUTE FUNCTION prevent_handed_over_billing();
CREATE UNIQUE INDEX "UQ_landlords_active_phone" ON landlords (phone) WHERE "deletedAt" IS NULL AND phone IS NOT NULL;
INSERT INTO roles (code,name,permissions,system) VALUES ('owner','所有者',ARRAY['*'],true);
DO $$ DECLARE owner_id uuid; BEGIN
SELECT id INTO STRICT owner_id FROM roles WHERE code='owner';
EXECUTE format('CREATE UNIQUE INDEX users_single_owner ON users ("roleId") WHERE "roleId" = %L', owner_id);
        EXECUTE format('ALTER TABLE users ADD CONSTRAINT active_owner CHECK ("roleId" IS DISTINCT FROM %L OR "disabledAt" IS NULL)', owner_id);
      END $$;
      CREATE FUNCTION check_owner_retained() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM roles WHERE id = OLD."roleId" AND code = 'owner')
          AND EXISTS (SELECT 1 FROM system_state WHERE initialized)
          AND NOT EXISTS (SELECT 1 FROM users WHERE "roleId" = OLD."roleId" AND "disabledAt" IS NULL)
          THEN RAISE EXCEPTION '已初始化系统必须保留一位启用的所有者'; END IF;
        RETURN NULL;
      END $$;
      CREATE CONSTRAINT TRIGGER owner_retained AFTER UPDATE OF "roleId" OR DELETE ON users
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_owner_retained();


INSERT INTO public.system_state (key) VALUES ('default');
INSERT INTO public.fee_types (name) VALUES
  ('管理费'), ('卫生费'), ('电梯费'), ('物业费'), ('网络费'), ('其他');
    `);
    await normalizeOptionalText(runner);
  }

  down(): Promise<void> {
    return Promise.reject(
      new Error('初始基线包含全部业务表，不能通过迁移回退删除。'),
    );
  }
}
