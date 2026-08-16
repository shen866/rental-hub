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
import { User } from '../../users/entities/user.entity';
import { Bill } from './bill.entity';

/** 收款方式（DEPOSIT_DEDUCT = 押金抵扣，仅收款侧） */
export enum PaymentMethod {
  CASH = 'CASH',
  WECHAT = 'WECHAT',
  ALIPAY = 'ALIPAY',
  BANK_TRANSFER = 'BANK_TRANSFER',
  OTHER = 'OTHER',
  DEPOSIT_DEDUCT = 'DEPOSIT_DEDUCT',
}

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

  /** 抹零减免金额（0~1 元） */
  @Column('decimal', {
    precision: 10,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  waiverAmount: number;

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
