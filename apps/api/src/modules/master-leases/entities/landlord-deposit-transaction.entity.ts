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
import { LandlordDeposit } from './landlord-deposit.entity';

/** 付房东押金流水类型：支付 / 被房东扣减 / 从房东回收（RECOVER 区别于租客侧的 REFUND，方向相反） */
export enum LandlordDepositTransactionType {
  PAY = 'PAY',
  DEDUCT = 'DEDUCT',
  RECOVER = 'RECOVER',
}

/**
 * 付房东押金流水：付房东押金付款事实的唯一事实源（PAY 自带 method/paidAt），
 * 不经 Expense/Disbursement；押金净头寸也由本流水汇总。
 */
@Entity('landlord_deposit_transactions')
@Index(['landlordDepositId', 'paidAt'])
export class LandlordDepositTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  landlordDepositId: string;

  @Column({ type: 'enum', enum: LandlordDepositTransactionType })
  type: LandlordDepositTransactionType;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  /** 付款方式（无现金流的结转/扣减流水为空） */
  @Column({ type: 'enum', enum: PaymentMethod, nullable: true })
  method?: PaymentMethod | null;

  @Column({ type: 'timestamptz' })
  paidAt: Date;

  /** 操作人 */
  @Column({ type: 'varchar', nullable: true })
  operatorId?: string | null;

  /** 押金应付付款流水（付款经应付账单 Disbursement，回写时记录；结转/迁入等无现金流流水为空） */
  @Column({ type: 'uuid', nullable: true })
  disbursementId?: string | null;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => LandlordDeposit)
  @JoinColumn({ name: 'landlordDepositId' })
  landlordDeposit: LandlordDeposit;

  @CreateDateColumn()
  createdAt: Date;
}
