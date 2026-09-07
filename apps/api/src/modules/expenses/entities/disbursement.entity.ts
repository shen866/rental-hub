import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { User } from '../../identity/entities/user.entity';
import { Expense } from './expense.entity';

/** 付款记录：一笔针对应付的实付（与收款同构，无抹零） */
@Entity('disbursements')
@Index(['expenseId', 'paidAt'])
export class Disbursement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  expenseId: string;

  /** 操作人 */
  @Column()
  paidById: string;

  /** 实付金额 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  @Column({ type: 'enum', enum: PaymentMethod })
  method: PaymentMethod;

  @Column({ type: 'timestamptz' })
  paidAt: Date;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Expense, (expense) => expense.disbursements)
  @JoinColumn({ name: 'expenseId' })
  expense: Expense;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'paidById' })
  paidBy: User;

  @CreateDateColumn()
  createdAt: Date;
}
