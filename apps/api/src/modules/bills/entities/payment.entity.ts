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
import { User } from '../../identity/entities/user.entity';
import { Bill } from './bill.entity';
import { PaymentMethod } from './payment-method.enum';

/** 收款记录：一笔针对账单的实收（负额为退付或冲正红冲流水） */
@Entity('payments')
@Index(['billId', 'paidAt'])
@Index('UQ_payment_request', ['billId', 'requestId'], { unique: true })
@Index('uq_payments_reversal_of', ['reversalOfId'], { unique: true })
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  billId: string;

  @Column({ type: 'uuid', nullable: true })
  requestId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  refundId?: string | null;

  /** 操作人 */
  @Column()
  recordedById: string;

  /** 实收金额 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  /** 减免金额（0~MAX_DISCOUNT_AMOUNT 元，含抹零与小额优惠，见 settlement.util） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  discountAmount: number;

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

  @ManyToOne(() => Bill, (bill) => bill.payments)
  @JoinColumn({ name: 'billId' })
  bill: Bill;

  @ManyToOne(() => Payment, { nullable: true })
  @JoinColumn({ name: 'reversalOfId' })
  reversalOf?: Payment | null;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'recordedById' })
  recordedBy: User;

  @CreateDateColumn()
  createdAt: Date;
}
