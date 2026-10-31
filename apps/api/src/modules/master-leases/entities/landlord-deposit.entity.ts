import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { LandlordDepositTransaction } from './landlord-deposit-transaction.entity';
import { MasterLease } from './master-lease.entity';
import { OrganizationScopedEntity } from '../../../shared/database/organization-scoped.entity';

/** 付房东押金状态（与租客侧同一套约定） */
export enum LandlordDepositStatus {
  UNPAID = 'UNPAID',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
  REFUNDED = 'REFUNDED',
  DEDUCTED = 'DEDUCTED',
}

/**
 * 付房东押金（资产）：金额字段是 LandlordDepositTransaction 流水
 * 在事务内重算的冗余快照，唯一事实源是流水。
 */
@Entity('landlord_deposits')
export class LandlordDeposit extends OrganizationScopedEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  masterLeaseId: string;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  /** 已付给房东 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  paidAmount: number;

  /** 退房时被房东扣减（欠费/损坏） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  deductedAmount: number;

  /** 退房时从房东处回收 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  refundedAmount: number;

  @Column({
    type: 'enum',
    enum: LandlordDepositStatus,
    default: LandlordDepositStatus.UNPAID,
  })
  status: LandlordDepositStatus;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => MasterLease)
  @JoinColumn({ name: 'masterLeaseId' })
  masterLease: MasterLease;

  @OneToMany(
    () => LandlordDepositTransaction,
    (transaction) => transaction.landlordDeposit,
  )
  transactions: LandlordDepositTransaction[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
