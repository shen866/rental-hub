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

/** 应付账单：某个账期应付给房东的一笔款项（与应收账单同构） */
@Entity('expenses')
@Index(['organizationId', 'status'])
@Index(['masterLeaseId', 'billingDate'])
export class Expense {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  @Column()
  masterLeaseId: string;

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

  @ManyToOne(() => MasterLease)
  @JoinColumn({ name: 'masterLeaseId' })
  masterLease: MasterLease;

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
