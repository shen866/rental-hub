import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Checkout } from './checkout.entity';

/** 清算单状态 */
export enum SettlementStatus {
  PENDING = 'PENDING',
  SETTLED = 'SETTLED',
}

/**
 * 清算单（双侧共用）：清算时刻的只读快照，记录计算依据供追溯；
 * 不回写、不参与后续汇总，资金事实以流水为准。
 */
@Entity('settlements')
@Index(['organizationId'])
export class Settlement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  @Column()
  checkoutId: string;

  @Column({ type: 'varchar', nullable: true })
  leaseId?: string | null;

  @Column({ type: 'varchar', nullable: true })
  masterLeaseId?: string | null;

  /** 未结账单（租客侧）/ 未结应付（房东侧） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  unpaidAmount: number;

  /** 尾期水电 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  utilityAmount: number;

  /** 损坏扣款 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  damageAmount: number;

  /** 押金抵扣额（租客侧抵扣 / 房东侧被扣） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  depositAppliedAmount: number;

  /** 押金退回额（退租客 / 从房东回收） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  depositReturnedAmount: number;

  /** 尾账差额：押金不足时租客倒欠（租客侧）/ 二房东补付（房东侧） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  outstandingAmount: number;

  @Column({
    type: 'enum',
    enum: SettlementStatus,
    default: SettlementStatus.PENDING,
  })
  status: SettlementStatus;

  @ManyToOne(() => Checkout)
  @JoinColumn({ name: 'checkoutId' })
  checkout: Checkout;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
