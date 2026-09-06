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
import { Deposit } from './deposit.entity';

/** 收租客押金流水类型：收取 / 退租客 / 抵扣欠费·损坏 */
export enum DepositTransactionType {
  CHARGE = 'CHARGE',
  REFUND = 'REFUND',
  DEDUCT = 'DEDUCT',
}

/**
 * 收租客押金流水：押金资金事实的唯一事实源。
 * Deposit.paidAmount/refundedAmount/deductedAmount 是流水在事务内重算的冗余快照（§3.2）。
 * DEDUCT 固定 method=DEPOSIT_DEDUCT 并关联对应 Payment；无现金流的结转流水 method 为空。
 */
@Entity('deposit_transactions')
@Index(['depositId', 'createdAt'])
export class DepositTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  depositId: string;

  @Column({ type: 'enum', enum: DepositTransactionType })
  type: DepositTransactionType;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  /** 收退方式（DEDUCT 固定 DEPOSIT_DEDUCT；无现金流的结转/账单联动 CHARGE 为空） */
  @Column({ type: 'enum', enum: PaymentMethod, nullable: true })
  method?: PaymentMethod | null;

  /** 操作人 */
  @Column({ type: 'varchar', nullable: true })
  operatorId?: string | null;

  /** 抵扣关联的 Payment(DEPOSIT_DEDUCT) */
  @Column({ type: 'varchar', nullable: true })
  paymentId?: string | null;

  /** 退租结算关联的验收单；作废重算时按验收单记等额负流水冲回 */
  @Column({ type: 'uuid', nullable: true })
  checkoutId?: string | null;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Deposit, (deposit) => deposit.transactions)
  @JoinColumn({ name: 'depositId' })
  deposit: Deposit;

  @CreateDateColumn()
  createdAt: Date;
}
