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

/** 收租客押金流水类型：收取 / 退租客 / 抵扣·结转 */
export enum DepositTransactionType {
  CHARGE = 'CHARGE',
  REFUND = 'REFUND',
  DEDUCT = 'DEDUCT',
}

/**
 * 收租客押金流水：押金资金事实的唯一事实源。
 * Deposit.paidAmount/refundedAmount/deductedAmount 是流水在事务内重算的冗余快照（§3.2）。
 * DEDUCT 用于续租押金结转（无现金流，method 为空）；退租不再产生抵扣流水，
 * 退租按已收全额记 REFUND（checkoutId 关联验收单，作废重算时负冲）。
 */
@Entity('deposit_transactions')
@Index(['depositId', 'createdAt'])
export class DepositTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  depositId: string;

  /** 对应现金流水（含冲正）；存量及非现金处置可为空。 */
  @Column({ type: 'uuid', nullable: true })
  paymentId?: string | null;

  @Column({ type: 'enum', enum: DepositTransactionType })
  type: DepositTransactionType;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  /** 收退方式（续租结转等无现金流流水为空） */
  @Column({ type: 'enum', enum: PaymentMethod, nullable: true })
  method?: PaymentMethod | null;

  /** 操作人 */
  @Column({ type: 'varchar', nullable: true })
  operatorId?: string | null;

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
