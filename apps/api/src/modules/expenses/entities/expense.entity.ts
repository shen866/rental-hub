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
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { Disbursement } from './disbursement.entity';
import { ExpenseItem } from './expense-item.entity';

/** 应付状态：待付 / 待总表读数 / 已结清 / 已作废（与账单同构，无核销） */
export enum ExpenseStatus {
  UNPAID = 'UNPAID',
  PENDING = 'PENDING',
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

/** 应付账单：某个账期应付给房东的一笔款项（与应收账单同构） */
@Entity('expenses')
@Check(
  'CHK_expense_source',
  `(source = 'CONTRACT' AND "masterLeaseId" IS NOT NULL) OR (source = 'MANUAL' AND "apartmentId" IS NOT NULL AND payee IS NOT NULL AND "expenseCategory" IS NOT NULL AND "occurredDate" IS NOT NULL) OR (source = 'DEPOSIT' AND "masterLeaseId" IS NOT NULL)`,
)
@Index(['masterLeaseId', 'billingDate'])
export class Expense {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  masterLeaseId: string | null;

  @Column({ type: 'varchar', default: ExpenseSource.CONTRACT })
  source: ExpenseSource;
  @Column({ type: 'uuid', nullable: true }) apartmentId: string | null;
  @Column({ type: 'varchar', nullable: true }) payee: string | null;
  @Column({ type: 'varchar', nullable: true }) expenseCategory: string | null;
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

  /** 出账日期（预付账期开始日） */
  @Column({ type: 'date' })
  billingDate: Date;

  /** 应付截止日期 */
  @Column({ type: 'date' })
  dueDate: Date;

  @Column({ type: 'enum', enum: ExpenseStatus, default: ExpenseStatus.UNPAID })
  status: ExpenseStatus;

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
