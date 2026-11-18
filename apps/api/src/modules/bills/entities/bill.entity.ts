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
import { BillItem } from './bill-item.entity';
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

/** 出账引擎生成的首期与周期账单。 */
export const AUTOMATIC_BILL_SOURCES = [BillSource.INITIAL, BillSource.PERIODIC];

/** 账单：某个账期应向租约收取的一笔款项 */
@Entity('bills')
@Index(['leaseId', 'billingDate'])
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

  /**
   * 账单名称：按来源语义命名——首期账单「首期账单」、周期账单「YYYY-MM 账期」、
   * 退租结算「退租结算」、押金账单取押金条目名（如「房间押金」）、外部导入「外部导入账单」。
   * 详见 utils/bill-name。
   */
  @Column({ type: 'varchar', nullable: true })
  name?: string | null;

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

  /** 已确认项目合计，收款上限的唯一金额来源。 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  confirmedAmount: number;

  @Column({ type: 'int', default: 0 })
  revision: number;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Lease)
  @JoinColumn({ name: 'leaseId' })
  lease: Lease;

  @OneToMany(() => BillItem, (item) => item.bill)
  items: BillItem[];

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
