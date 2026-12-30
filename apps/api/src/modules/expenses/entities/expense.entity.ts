import { addMoney } from '../../../common/utils/money.util';
import { ApiHideProperty } from '@nestjs/swagger';
import { Apartment } from '../../apartments/entities/apartment.entity';
import {
  Column,
  Check,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VirtualColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { Disbursement } from './disbursement.entity';
import { ExpenseItem } from './expense-item.entity';

/** 应付状态：待付、待追回、已结清、已作废 */
export enum ExpenseStatus {
  UNPAID = 'UNPAID',
  REFUND_PENDING = 'REFUND_PENDING',
  PAID = 'PAID',
  VOID = 'VOID',
}

/**
 * 应付来源：合同周期应付（CONTRACT）/ 手工支出（MANUAL）/ 押金应付（DEPOSIT）。
 * DEPOSIT 为签约/续租时按押金差额单独生成的账单，不参与周期出账游标与合同级付款分摊。
 */
export enum ExpenseSource {
  CONTRACT = 'CONTRACT',
  MANUAL = 'MANUAL',
  DEPOSIT = 'DEPOSIT',
}

/**
 * 周期应付账单种类：租金 / 水电。
 * 租金与外部水电账单分开成账、分开付款。
 * 手工支出与押金账单无此区分（为 null）。
 */
export enum ExpenseBillKind {
  RENT = 'RENT',
  UTILITY = 'UTILITY',
}

/** 应付账单：某个账期应付给房东的一笔款项（与账单同构） */
@Entity('expenses')
@Check(
  'CHK_expense_source',
  `num_nonnulls("apartmentId","masterLeaseId")=1 AND ((source IN ('CONTRACT','DEPOSIT') AND "masterLeaseId" IS NOT NULL)
    OR (source='MANUAL' AND "expenseCategory" IS NOT NULL AND "occurredDate" IS NOT NULL))`,
)
@Index(['masterLeaseId', 'billingDate'])
export class Expense {
  @Column({ type: 'uuid', nullable: true }) utilityContractId?: string;
  @Column({ type: 'varchar', nullable: true }) utilityMonth?: string;
  @Column({ type: 'varchar', length: 255, nullable: true }) voucherName:
    string | null;
  @ApiHideProperty()
  @Column({ type: 'bytea', nullable: true, select: false })
  voucherData?: Buffer;
  @ApiHideProperty()
  @Column({ type: 'uuid', nullable: true, select: false })
  sourceWorkOrderId?: string;
  @VirtualColumn({
    type: 'boolean',
    query: (alias) => `${alias}."sourceWorkOrderId" IS NOT NULL`,
  })
  fromWorkOrder?: boolean;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 关联应付原单，周期生成始终按原单判重。 */
  @Column({ type: 'uuid', nullable: true })
  adjustsExpenseId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  masterLeaseId: string | null;

  @Column({ type: 'varchar', default: ExpenseSource.CONTRACT })
  source: ExpenseSource;

  /** 周期账单种类（租金 / 水电）；手工支出、押金账单与拆分前的存量合并账单为 null */
  @Column({ type: 'enum', enum: ExpenseBillKind, nullable: true })
  billKind: ExpenseBillKind | null;
  @Column({ type: 'uuid', nullable: true }) apartmentId: string | null;
  @Column({ type: 'varchar', nullable: true }) payee: string | null;
  @Column({ type: 'varchar', nullable: true }) expenseCategory: string | null;
  @Column({ type: 'varchar', nullable: true }) expenseType: string | null;
  @Column({ type: 'date', nullable: true }) occurredDate: Date | null;
  @Column({ type: 'varchar', nullable: true }) voucher: string | null;
  @Column({ type: 'uuid', nullable: true }) recordedById: string | null;
  @Column({ default: 0 }) revision: number;

  @ManyToOne(() => Apartment, { nullable: true })
  @JoinColumn({
    name: 'apartmentId',
    foreignKeyConstraintName: 'FK_expense_apartment',
  })
  apartment?: Apartment | null;

  /** 正式交接保留原应付标识，供再次导出与接收方去重。 */
  @Column({ type: 'varchar', nullable: true }) openingSourceId?: string | null;

  /** 实际出账日期 */
  @Column({ type: 'date' })
  billingDate: Date;

  /** 费用所属账期开始日 */
  @Column({ type: 'date' })
  periodStart: Date;

  /** 应付截止日期 */
  @Column({ type: 'date' })
  dueDate: Date;

  @Column({ type: 'enum', enum: ExpenseStatus, default: ExpenseStatus.UNPAID })
  status: ExpenseStatus;

  @Column('decimal', {
    precision: 12,
    scale: 2,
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

  /** 非现金冲抵，正数抵减待付，负数抵减待追回。 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  settlementOffsetAmount: number;

  /** 历史累计已付：不创建虚构付款流水，不计入迁入后的现金支出。 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  openingPaidAmount: number;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => MasterLease, { nullable: true })
  @JoinColumn({ name: 'masterLeaseId' })
  masterLease: MasterLease | null;

  @OneToMany(() => ExpenseItem, (item) => item.expense)
  items: ExpenseItem[];

  @OneToMany(() => Disbursement, (disbursement) => disbursement.expense)
  disbursements: Disbursement[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}

export function expenseBalance(expense: {
  totalAmount: number;
  paidAmount: number;
  settlementOffsetAmount?: number;
}) {
  return addMoney(
    expense.totalAmount,
    -expense.paidAmount,
    -(expense.settlementOffsetAmount ?? 0),
  );
}
