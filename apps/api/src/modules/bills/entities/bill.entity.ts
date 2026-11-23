import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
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

/** 费用实例即账单；每张单据只记录一项费用，收款直接核销本单。 */
@Entity('bills')
@Index(['leaseId', 'billingDate'])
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
    where: `source IN ('INITIAL', 'PERIODIC') AND status != 'VOID' AND "deletedAt" IS NULL`,
  },
)
@Index('uq_bills_ref', ['ref'], { unique: true, where: '"deletedAt" IS NULL' })
export class Bill {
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

  @Column({
    type: 'enum',
    enum: AmountConfirmation,
    default: AmountConfirmation.CONFIRMED,
  })
  confirmation: AmountConfirmation;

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
    default: 0,
    transformer: decimalTransformer,
  })
  totalAmount: number;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  paidAmount: number;

  /** 本费用已确认的应收金额，待抄表时为零。 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  confirmedAmount: number;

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

  @OneToMany(() => Payment, (payment) => payment.bill)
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
