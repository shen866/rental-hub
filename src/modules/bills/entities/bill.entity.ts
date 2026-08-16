import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Lease } from '../../leases/entities/lease.entity';
import { BillItem } from './bill-item.entity';
import { Payment } from './payment.entity';

/** 账单状态：待收 / 待抄表 / 已结清 / 已作废 / 已核销（WRITTEN_OFF 仅应收侧，核销终态） */
export enum BillStatus {
  UNPAID = 'UNPAID',
  PENDING = 'PENDING',
  PAID = 'PAID',
  VOID = 'VOID',
  WRITTEN_OFF = 'WRITTEN_OFF',
}

/** 账单来源：周期账单 / 退租尾账 / 押金账单 */
export enum BillSource {
  PERIODIC = 'PERIODIC',
  SETTLEMENT = 'SETTLEMENT',
  DEPOSIT = 'DEPOSIT',
}

/** 账单：某个账期应向租约收取的一笔款项 */
@Entity('bills')
@Index(['organizationId', 'status'])
@Index(['leaseId', 'billingDate'])
export class Bill {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  @Column()
  leaseId: string;

  /** 出账日期（预付账期开始日） */
  @Column({ type: 'date' })
  billingDate: Date;

  /** 应收截止日期 */
  @Column({ type: 'date' })
  dueDate: Date;

  @Column({ type: 'enum', enum: BillStatus, default: BillStatus.UNPAID })
  status: BillStatus;

  /** 账单来源（默认周期账单；尾账由原未结账单改标 SETTLEMENT，不新建重复账单） */
  @Column({ type: 'enum', enum: BillSource, default: BillSource.PERIODIC })
  source: BillSource;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  totalAmount: number;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  paidAmount: number;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Lease)
  @JoinColumn({ name: 'leaseId' })
  lease: Lease;

  @OneToMany(() => BillItem, (item) => item.bill)
  items: BillItem[];

  @OneToMany(() => Payment, (payment) => payment.bill)
  payments: Payment[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
