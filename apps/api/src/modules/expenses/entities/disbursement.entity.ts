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

/** 付款记录：一笔针对应付的实付（与收款同构，无抹零；负额为冲正红冲流水） */
@Entity('disbursements')
@Index(['expenseId', 'paidAt'])
@Index('IDX_disbursement_request', ['requestId'])
@Index('uq_disbursements_reversal_of', ['reversalOfId'], { unique: true })
export class Disbursement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  expenseId: string;

  @Column({ type: 'uuid', nullable: true })
  requestId?: string | null;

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

  /** 本笔所冲正的原流水 id（本笔为负向红冲流水时非空，唯一约束防重复冲正） */
  @Column({ type: 'uuid', nullable: true })
  reversalOfId?: string | null;

  /** 冲正时间：本笔被红冲的时间（未被冲正为 null，原流水上留痕） */
  @Column({ type: 'timestamptz', nullable: true })
  reversedAt?: Date | null;

  /** 冲正操作人：执行红冲的经办人（原流水上留痕） */
  @Column({ type: 'uuid', nullable: true })
  reversedById?: string | null;

  @ManyToOne(() => Expense, (expense) => expense.disbursements)
  @JoinColumn({ name: 'expenseId' })
  expense: Expense;

  @ManyToOne(() => Disbursement, { nullable: true })
  @JoinColumn({ name: 'reversalOfId' })
  reversalOf?: Disbursement | null;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'paidById' })
  paidBy: User;

  @CreateDateColumn()
  createdAt: Date;
}
