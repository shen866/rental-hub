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
import { Bill } from './bill.entity';
import { Payment } from './payment.entity';

/** 核销记录：一笔收款对一张账单的抵扣；负数用于退款或冲正回滚。 */
@Entity('payment_allocations')
@Index(['paymentId', 'createdAt'])
@Index(['billId', 'createdAt'])
export class PaymentAllocation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  paymentId: string;

  @Column('uuid')
  billId: string;

  @Column({ type: 'uuid', nullable: true })
  refundId?: string | null;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  discountAmount: number;

  @ManyToOne(() => Payment, (payment) => payment.allocations)
  @JoinColumn({ name: 'paymentId' })
  payment: Payment;

  @ManyToOne(() => Bill, (bill) => bill.allocations)
  @JoinColumn({ name: 'billId' })
  bill: Bill;

  @CreateDateColumn()
  createdAt: Date;
}
