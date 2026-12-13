import { ApiHideProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToMany,
  JoinTable,
  VirtualColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { User } from '../../identity/entities/user.entity';
import { Lease } from '../../leases/entities/lease.entity';
import { PaymentAllocation } from './payment-allocation.entity';
import { Bill } from './bill.entity';
import { PaymentMethod } from '../../../shared/payment-method.enum';

/** 收款记录：一笔完整实收；通过核销记录支持抵多张账单，负额仅用于历史退付或冲正。 */
@Entity('payments')
@Index(['leaseId', 'paidAt'])
@Index('idx_payments_paid_at_id', ['paidAt', 'id'])
@Index('IDX_payment_request', ['requestId'])
@Index('uq_payments_transaction', ['transactionId'], {
  unique: true,
  where: '"transactionId" IS NOT NULL',
})
@Index('uq_payments_reversal_of', ['reversalOfId'], { unique: true })
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 首个核销账单，仅作展示兼容；完整多对多关系见 allocations。 */
  @VirtualColumn({
    type: 'uuid',
    query: (payment) =>
      `SELECT "billId" FROM primary_payment_bills WHERE "paymentId"=${payment}.id`,
  })
  billId?: string | null;

  @Column('uuid')
  leaseId: string;

  @Column({ type: 'uuid', nullable: true })
  requestId?: string | null;

  /** 第三方支付交易号，全局唯一；重复回调直接返回本笔处理结果。 */
  @Column({ type: 'varchar', length: 128, nullable: true })
  transactionId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  refundId?: string | null;

  @Column()
  recordedById: string;

  /** 本笔实际收到的全部金额，不随核销或退款改写。 */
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

  /** 尚未核销的实收余额；多付部分保留在这里，不增加账单已收。 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  unallocatedAmount: number;

  @Column({ type: 'enum', enum: PaymentMethod })
  method: PaymentMethod;

  @Column({ type: 'timestamptz' })
  paidAt: Date;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @Column({ type: 'uuid', nullable: true })
  reversalOfId?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  reversedAt?: Date | null;

  @Column({ type: 'uuid', nullable: true })
  reversedById?: string | null;

  @ApiHideProperty()
  @ManyToMany(() => Bill, (bill) => bill.payments, { persistence: false })
  @JoinTable({
    name: 'primary_payment_bills',
    synchronize: false,
    joinColumn: { name: 'paymentId' },
    inverseJoinColumn: { name: 'billId' },
  })
  primaryBills?: Bill[];

  bill?: Bill | null;

  @ManyToOne(() => Lease)
  @JoinColumn({ name: 'leaseId' })
  lease: Lease;

  @OneToMany(() => PaymentAllocation, (allocation) => allocation.payment)
  allocations: PaymentAllocation[];

  @ManyToOne(() => Payment, { nullable: true })
  @JoinColumn({ name: 'reversalOfId' })
  reversalOf?: Payment | null;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'recordedById' })
  recordedBy: User;

  @CreateDateColumn()
  createdAt: Date;
}
