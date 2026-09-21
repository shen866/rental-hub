import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Expense } from './expense.entity';

/**
 * 应付条目类别（DEPOSIT 仅出现在押金应付账单，付款经 Disbursement 并回写
 * LandlordDepositTransaction；OTHER 承载强制清退损失等一次性成本）
 */
export enum ExpenseCategory {
  RENT = 'RENT',
  UTILITY = 'UTILITY',
  DEPOSIT = 'DEPOSIT',
  OTHER = 'OTHER',
}

/** 应付条目：应付账单内的一项费用明细 */
@Entity('expense_items')
export class ExpenseItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  expenseId: string;

  @Column({ type: 'enum', enum: ExpenseCategory })
  category: ExpenseCategory;

  /** 展示名称，如「整租租金」「水费」 */
  @Column()
  name: string;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  amount: number;

  /** 费用所属周期 */
  @Column({ type: 'date' })
  periodStart: Date;

  @Column({ type: 'date' })
  periodEnd: Date;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Expense, (expense) => expense.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'expenseId' })
  expense: Expense;

  @CreateDateColumn()
  createdAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
