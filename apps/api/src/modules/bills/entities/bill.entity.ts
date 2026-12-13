import { DepositType } from '../../deposit-accounts/entities/deposit.entity';
import { MeterType } from '../../apartments/entities/meter.entity';
import { BillStatementItem } from './bill-statement-item.entity';
import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import {
  OneToOne,
  VirtualColumn,
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  ManyToMany,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Lease } from '../../leases/entities/lease.entity';
import { AmountConfirmation, BillCategory } from './receivable.types';
import { Payment } from './payment.entity';
import { PaymentAllocation } from './payment-allocation.entity';

/** 账单状态：待收 / 待抄表 / 已结清 / 已作废 / 已核销（WRITTEN_OFF 保留处置事实，允许追缴回收） */
export enum BillStatus {
  UNVERIFIED = 'UNVERIFIED',
  UNPAID = 'UNPAID',
  PARTIAL = 'PARTIAL',
  PENDING = 'PENDING',
  REFUND_PENDING = 'REFUND_PENDING',
  PAID = 'PAID',
  VOID = 'VOID',
  WRITTEN_OFF = 'WRITTEN_OFF',
}

/** 账单来源：外部导入 / 首期 / 周期 / 退租轧差结算 / 押金 / 工单 / 合同外费用 */
export enum BillSource {
  HISTORY = 'HISTORY',
  INITIAL = 'INITIAL',
  PERIODIC = 'PERIODIC',
  SETTLEMENT = 'SETTLEMENT',
  DEPOSIT = 'DEPOSIT',
  WORK_ORDER = 'WORK_ORDER',
  EXTRA = 'EXTRA',
}

/** 已结清账单的差额调整用途；负金额单均须实际退付。 */
export enum BillAdjustmentType {
  SUPPLEMENT = 'SUPPLEMENT',
  REDUCTION = 'REDUCTION',
  REFUND = 'REFUND',
}

/** 可独立核销的费用明细。确认出账后通过 statementId 归属整张账单。 */
@Entity('bills')
@Check('CHK_bill_deposit_type', `"depositType" IS NULL OR category='DEPOSIT'`)
@Check(
  'CHK_bill_checkout_superseded',
  `NOT "supersededByCheckout" OR (category='UTILITY' AND source IN ('INITIAL','PERIODIC') AND confirmation='CONFIRMED' AND "confirmedAmount"=0 AND "totalAmount"=0)`,
)
@Check(
  'CHK_bill_amount_confirmation',
  `(confirmation='CONFIRMED' AND "totalAmount" IS NOT NULL AND "confirmedAmount" IS NOT NULL) OR
        (confirmation<>'CONFIRMED' AND category='UTILITY' AND "meterType" IS NOT NULL AND "totalAmount" IS NULL AND "confirmedAmount" IS NULL)`,
)
@Check(
  'CHK_bill_meter_type',
  `("meterType" IS NULL OR category='UTILITY') AND
          (category<>'UTILITY' OR source NOT IN ('INITIAL','PERIODIC') OR "meterType" IS NOT NULL)`,
)
@Index(
  'uq_automatic_deposit',
  ['leaseId', 'billingCycleStart', 'depositType'],
  {
    unique: true,
    where: `source IN ('INITIAL','PERIODIC') AND status <> 'VOID' AND "deletedAt" IS NULL AND "depositType" IS NOT NULL`,
  },
)
@Index('uq_metered_period', ['leaseId', 'billingCycleStart', 'meterType'], {
  unique: true,
  where: `source IN ('INITIAL','PERIODIC') AND status <> 'VOID' AND "deletedAt" IS NULL AND "meterType" IS NOT NULL`,
})
@Index(['leaseId', 'billingDate'])
@Index('idx_bills_open_status', ['status', 'leaseId'], {
  where: `status IN ('PENDING','PARTIAL','UNPAID') AND "deletedAt" IS NULL`,
})
@Index('idx_bills_adjusts_bill', ['adjustsBillId'])
@Index(
  'UQ_checkout_rent_adjustment',
  ['adjustmentCheckoutId', 'adjustsBillId'],
  {
    unique: true,
    where: '"adjustmentCheckoutId" IS NOT NULL AND "deletedAt" IS NULL',
  },
)
@Index(
  'uq_automatic_receivable',
  ['leaseId', 'billingCycleStart', 'category', 'name'],
  {
    unique: true,
    where: `source IN ('INITIAL', 'PERIODIC') AND status != 'VOID' AND "deletedAt" IS NULL AND "meterType" IS NULL`,
  },
)
@Index('uq_bills_ref', ['ref'], { unique: true, where: '"deletedAt" IS NULL' })
export class Bill {
  @Column({ type: 'uuid', nullable: true })
  termsVersionId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  correctionId?: string | null;

  /** 原账期漏录的合同附加费，以当期房租为原始凭据。 */
  @Column({ type: 'text', nullable: true })
  addedFeeName?: string | null;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  meterUnitPrice?: number | null;

  @Column({ type: 'integer', nullable: true })
  meterCycleMonths?: number | null;

  @VirtualColumn({
    type: 'uuid',
    query: (bill) =>
      `SELECT i."statementId" FROM bill_statement_items i WHERE i."billId"=${bill}.id`,
  })
  statementId?: string | null;

  @ApiHideProperty()
  @OneToOne(() => BillStatementItem, (item) => item.bill)
  issuance?: BillStatementItem | null;

  @VirtualColumn({
    type: 'numeric',
    transformer: decimalTransformer,
    query: (bill) =>
      `SELECT i."issuedAmount" FROM bill_statement_items i WHERE i."billId"=${bill}.id`,
  })
  issuedAmount?: number | null;

  /** 历史累计已收：不创建虚构收款流水，不计入导入当日收入。 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  openingPaidAmount: number;

  @Column({ type: 'varchar', nullable: true })
  importBatchId?: string | null;

  @Column({ type: 'varchar', nullable: true })
  historicalRef?: string | null;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  openingReductionAmount: number;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  leaseId: string;

  /**
   * 账单编号：ZD + 出账年月 + 4 位序号（如 ZD2026090001），按出账月份内取最小空缺序号；
   * 在用账单（未软删）内唯一，软删账单的编号可复用。详见 utils/bill-ref。
   */
  @Column({ type: 'varchar' })
  ref: string;

  /** 费用名称，如租金、水费、电费、管理费。 */
  @Column({ type: 'varchar' })
  name: string;

  @Column({ type: 'enum', enum: BillCategory })
  category: BillCategory;

  /** 关联的押金种类；普通费用和无分类历史押金为空。 */
  @ApiProperty({ enum: DepositType, nullable: true })
  @Column({
    type: 'enum',
    enum: DepositType,
    enumName: 'deposits_type_enum',
    nullable: true,
  })
  depositType: DepositType | null;

  /** 参与抄表核算的表计类型。 */
  @ApiProperty({ enum: MeterType, nullable: true })
  @Column({
    type: 'enum',
    enum: MeterType,
    enumName: 'meters_type_enum',
    nullable: true,
  })
  meterType: MeterType | null;

  @Column({
    type: 'enum',
    enum: AmountConfirmation,
    default: AmountConfirmation.CONFIRMED,
  })
  confirmation: AmountConfirmation;

  /** 退租尾期实算已覆盖本期水电。 */
  @Column({ default: false })
  supersededByCheckout: boolean;

  @Column({ type: 'varchar', nullable: true })
  confirmationReason?: string | null;

  /** 出账所属周期，仅用于汇总和自动出账幂等；费用周期单独记录。 */
  @Column({ type: 'date' })
  billingCycleStart: Date;

  @Column({ type: 'date' })
  periodEnd: Date;

  @Column({ type: 'uuid', nullable: true })
  adjustmentCheckoutId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  adjustsBillId?: string | null;

  @Column({ type: 'varchar', nullable: true })
  adjustmentType?: BillAdjustmentType | null;

  /** 首次结清后永久锁定金额；退款或冲正不会解除锁定。 */
  @Column({ type: 'timestamptz', nullable: true })
  amountLockedAt?: Date | null;

  /** 实际出账日期 */
  @Column({ type: 'date' })
  billingDate: Date;

  /** 费用所属账期开始日，周期账单幂等与经营指标均以此为口径 */
  @Column({ type: 'date' })
  periodStart: Date;

  /** 应收截止日期 */
  @Column({ type: 'date', nullable: true })
  dueDate: Date | null;

  @Column({ type: 'enum', enum: BillStatus, default: BillStatus.UNPAID })
  status: BillStatus;

  /** 账单来源：外部导入 / 首期 / 周期 / 退租轧差结算 / 押金 / 工单 / 合同外费用 */
  @Column({ type: 'enum', enum: BillSource, default: BillSource.PERIODIC })
  source: BillSource;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  @ApiProperty({ type: Number, nullable: true })
  totalAmount: number | null;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  paidAmount: number;

  /** 本费用已确认的应收金额，未确认时为 NULL。 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  @ApiProperty({ type: Number, nullable: true })
  confirmedAmount: number | null;

  /** 退租费用之间的非现金抵扣，组内合计为零；不计入实收现金。 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  settlementOffsetAmount: number;

  @Column({ type: 'int', default: 0 })
  revision: number;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Lease)
  @JoinColumn({ name: 'leaseId' })
  lease: Lease;

  @ManyToMany(() => Payment, (payment) => payment.primaryBills, {
    persistence: false,
  })
  payments: Payment[];

  @OneToMany(() => PaymentAllocation, (allocation) => allocation.bill)
  allocations: PaymentAllocation[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}

/** 用于必须按确定金额结算的操作；缺少金额时终止写入。 */
export function requireBillAmount(bill: Pick<Bill, 'totalAmount'>) {
  if (bill.totalAmount == null) throw new Error('费用金额尚未确认');
  return bill.totalAmount;
}

/** 已出账费用按所属整单的交租日归期，未分单及历史费用沿用原日期。 */
export function receivableDueDate(
  bill: Pick<Bill, 'issuance' | 'dueDate' | 'billingCycleStart'>,
) {
  return (
    bill.issuance?.statement?.dueDate ?? bill.dueDate ?? bill.billingCycleStart
  );
}
