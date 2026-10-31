import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { DepositTransaction } from './deposit-transaction.entity';
import { Lease } from './lease.entity';
import { OrganizationScopedEntity } from '../../../shared/database/organization-scoped.entity';

/** 押金类型：房租押金 / 钥匙押金 */
export enum DepositType {
  ROOM = 'ROOM',
  KEY = 'KEY',
}

/** 押金状态（§4.3：PARTIAL = 实收未收足；处置终态优先级 DEDUCTED > REFUNDED） */
export enum DepositStatus {
  UNPAID = 'UNPAID',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
  REFUNDED = 'REFUNDED',
  DEDUCTED = 'DEDUCTED',
}

/** 租约押金：一份租约每种类型最多一笔 */
@Entity('deposits')
@Unique(['leaseId', 'type'])
export class Deposit extends OrganizationScopedEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  leaseId: string;

  /** 关联的押金账单（独立押金账单为存量口径；新口径为首期周期账单） */
  @Column({ type: 'varchar', nullable: true })
  billId?: string | null;

  /** 账单内的押金条目（首期合并口径下定位条目、收款分摊与退租清算使用） */
  @Column({ type: 'varchar', nullable: true })
  itemId?: string | null;

  @Column({ type: 'enum', enum: DepositType })
  type: DepositType;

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
  paidAmount: number;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  refundedAmount: number;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  deductedAmount: number;

  @Column({ type: 'enum', enum: DepositStatus, default: DepositStatus.UNPAID })
  status: DepositStatus;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Lease)
  @JoinColumn({ name: 'leaseId' })
  lease: Lease;

  @OneToMany(() => DepositTransaction, (transaction) => transaction.deposit)
  transactions: DepositTransaction[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
