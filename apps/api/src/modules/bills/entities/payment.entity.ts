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

/** 收款记录：一笔针对账单的实收 */
@Entity('payments')
@Index(['billId', 'paidAt'])
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  billId: string;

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

  @ManyToOne(() => Bill, (bill) => bill.payments)
  @JoinColumn({ name: 'billId' })
  bill: Bill;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'recordedById' })
  recordedBy: User;

  @CreateDateColumn()
  createdAt: Date;
}
