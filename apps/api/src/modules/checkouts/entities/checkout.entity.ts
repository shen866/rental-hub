import { ApiHideProperty } from '@nestjs/swagger';
import { CheckoutExtraFeeDto } from '../dto/checkout-extra-fee.dto';
import {
  Column,
  VirtualColumn,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Lease } from '../../leases/entities/lease.entity';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';

export type DepositBillSnapshot = {
  billId: string;
  totalAmount: number;
  amountLockedAt: string | null;
};

/** 验收单状态（创建即已验收，不存在待验收态） */
export enum CheckoutStatus {
  INSPECTED = 'INSPECTED',
  SETTLED = 'SETTLED',
  /** 已作废（结算被作废，可重新退租/退房生成新验收单） */
  VOID = 'VOID',
}

/** 退租/退房验收单（双侧共用）：leaseId 与 masterLeaseId 二选一 */
@Entity('checkouts')
export class Checkout {
  @VirtualColumn({
    type: 'jsonb',
    query: (checkout) =>
      `SELECT COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name',f.name,'amount',f.amount,'note',f.note))
      ORDER BY f.position),'[]') FROM checkout_extra_fees f WHERE f."checkoutId"=${checkout}.id`,
  })
  extraFees: CheckoutExtraFeeDto[];

  @Column('int', { nullable: true })
  returnedKeyCount: number | null;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  keyRefundAmount: number | null;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 租客侧退租 */
  @Column({ type: 'varchar', nullable: true })
  leaseId?: string | null;

  /** 房东侧退房 */
  @Column({ type: 'varchar', nullable: true })
  masterLeaseId?: string | null;

  @Column({ type: 'enum', enum: CheckoutStatus })
  status: CheckoutStatus;

  /** 验收说明 */
  @Column({ type: 'text', nullable: true })
  inspectionNote?: string | null;

  /** 损坏扣款（验收录入的输入事实，单一金额；明细表 P1） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  damageDeduction: number;

  /** 退租/退房日期（快照） */
  @Column({ type: 'date', nullable: true })
  terminateDate?: Date | null;

  /** 终表水表读数（快照，尾期水电实算依据） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  finalWaterReading?: number | null;

  /** 终表电表读数（快照） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  finalPowerReading?: number | null;

  /** 退租发起方式（发起退租时落库，办理结算时计算违约金/赔偿用）；房东侧为空 */
  @Column({ type: 'varchar', nullable: true })
  terminationReason?: string | null;

  /** 退租收敛押金应收前的原额及金额锁，作废时按最新核销事实恢复。 */
  @ApiHideProperty()
  @Column('jsonb', { default: () => "'[]'", select: false })
  depositBillSnapshots: DepositBillSnapshot[];

  /** 本次退租逐项费用单，原子作废与结清。 */
  @VirtualColumn({
    type: 'uuid',
    query: (checkout) =>
      `ARRAY(SELECT "billId" FROM checkout_settlement_bills WHERE "checkoutId"=${checkout}.id ORDER BY position)`,
  })
  settlementBillIds: string[];

  @ManyToOne(() => Lease)
  @JoinColumn({ name: 'leaseId' })
  lease?: Lease | null;

  @ManyToOne(() => MasterLease)
  @JoinColumn({ name: 'masterLeaseId' })
  masterLease?: MasterLease | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
