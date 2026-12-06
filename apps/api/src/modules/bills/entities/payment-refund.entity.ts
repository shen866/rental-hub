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
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { Payment } from './payment.entity';

/** 实际退款：独立记录并关联原收款，原收款金额与核销历史保持不变。 */
@Entity('payment_refunds')
@Index(['paymentId', 'refundedAt'])
@Index('uq_payment_refunds_request', ['requestId'], { unique: true })
export class PaymentRefund {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  paymentId: string;

  @Column('uuid')
  requestId: string;

  @Column('uuid')
  recordedById: string;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  @Column({ type: 'enum', enum: PaymentMethod })
  method: PaymentMethod;

  @Column({ type: 'timestamptz' })
  refundedAt: Date;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Payment)
  @JoinColumn({ name: 'paymentId' })
  payment: Payment;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'recordedById' })
  recordedBy: User;

  @CreateDateColumn()
  createdAt: Date;
}
