import type { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  ForeignKey,
  VirtualColumn,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApiHideProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import type { ImportHandover } from './import-handover';
import { ImportHandoverStateDto } from '../dto/import-handover-state.dto';
import { Room } from '../../apartments/entities/room.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { Deposit } from './deposit.entity';
import { LeaseContract } from './lease-contract.entity';
import { LeaseFee } from './lease-fee.entity';

/** 付款周期 */
export enum RentCycle {
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  YEARLY = 'YEARLY',
}

/** 付款周期对应的月数（应收出账 / 应付出账 / 尾期折算共用） */
export const CYCLE_MONTHS: Record<RentCycle, number> = {
  [RentCycle.MONTHLY]: 1,
  [RentCycle.QUARTERLY]: 3,
  [RentCycle.YEARLY]: 12,
};

/** 租约状态（RENEWED = 续租接替终态：不生效、不占用资源、退出排他） */
export enum LeaseStatus {
  DRAFT = 'DRAFT',
  PENDING_START = 'PENDING_START',
  TRANSFER_OUT = 'TRANSFER_OUT',
  TRANSFER_OUT_EARLY = 'TRANSFER_OUT_EARLY',
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  HANDED_OVER = 'HANDED_OVER',
  ACTIVE = 'ACTIVE',
  RENEWING = 'RENEWING',
  TERMINATED = 'TERMINATED',
  TERMINATED_EARLY = 'TERMINATED_EARLY',
  EXPIRED = 'EXPIRED',
  RENEWED = 'RENEWED',
  VOID = 'VOID',
}

/** 移交后原有账务只供查阅。 */
export const isHandedOver = (lease?: Pick<Lease, 'status'> | null) =>
  lease?.status === LeaseStatus.HANDED_OVER;

/**
 * 「不定期租约」= 无固定结束日（F-21 自动续租后的形态）：
 * 到期双方均未提出退租时自动转入，持续出账占用，退租不构成违约。
 */
export const isOpenEndedLease = (lease: { endDate: Date | null }): boolean =>
  lease.endDate === null;

/** 可继续出账并办理退租的租约状态。 */
export const EFFECTIVE_LEASE_STATUSES = [
  LeaseStatus.ACTIVE,
  LeaseStatus.RENEWING,
  LeaseStatus.EXPIRED,
];

/** 已结算的换房旧约在计租末日结束后退出，期间保持占用。 */
export const TRANSFER_OUT_STATUSES = [
  LeaseStatus.TRANSFER_OUT,
  LeaseStatus.TRANSFER_OUT_EARLY,
];

/** 排他签约范围包括换房旧约和为待生效合同预留的新房。 */
export const OCCUPYING_LEASE_STATUSES = [
  LeaseStatus.PENDING_PAYMENT,
  ...EFFECTIVE_LEASE_STATUSES,
  ...TRANSFER_OUT_STATUSES,
  LeaseStatus.PENDING_START,
];

/** 租约：房间与租客之间的一段租赁关系 */
@Entity('leases')
@Index('idx_lease_master_contract', ['masterLeaseId'])
@Index(['roomId', 'status'])
// 房间排他：同一房间同一时间最多一份生效租约（含到期未退仍占用者）
@Index('uq_leases_room_active', ['roomId'], {
  unique: true,
  where:
    "status IN ('PENDING_PAYMENT','ACTIVE','RENEWING','EXPIRED','PENDING_START','TRANSFER_OUT','TRANSFER_OUT_EARLY','TERMINATING')",
})
// 编号唯一：在用租约（未软删）内唯一，软删租约的编号不复用
@Index('uq_leases_ref', ['ref'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
export class Lease {
  /** 换房新约关联原合同，两份合同的交接不可单独作废。 */
  @ApiHideProperty()
  @ForeignKey(() => Lease, { name: 'fk_leases_transfer_from' })
  @Index('uq_leases_transfer_from', {
    unique: true,
    where: '"transferFromLeaseId" IS NOT NULL',
  })
  @Column({ type: 'uuid', nullable: true })
  transferFromLeaseId?: string | null;

  /** 最近一次固定期续约；首次签约时为空。 */
  @Column({ type: 'uuid', nullable: true })
  termsVersionId?: string | null;

  /** 导入收费接续范围；普通签约为 null。 */
  @ApiPropertyOptional({ type: () => ImportHandoverStateDto })
  @VirtualColumn({
    type: 'jsonb',
    query: (lease) =>
      `SELECT details FROM lease_import_details WHERE "leaseId"=${lease}.id`,
  })
  importHandover?: ImportHandover | null;

  /** 租约编号：系统签约与历史迁入共用 ZL 序列；迁入租约与其外部编号一致 */
  @Column({ type: 'varchar' })
  ref: string;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  roomId: string;

  @Column({ type: 'uuid' })
  masterLeaseId: string;

  @Column()
  tenantId: string;

  /** 起租日期（UTC 零点的日期） */
  @Column({ type: 'date' })
  startDate: Date;

  /**
   * 结束日期（UTC 零点的日期）。
   * null = 自动续租后的「不定期」形态：无固定到期日，持续占用并出账，退租不构成违约。
   */
  @Column({ type: 'date', nullable: true })
  endDate: Date | null;

  /** 退租意向，与租约状态和账期独立。 */
  @VirtualColumn({
    type: 'jsonb',
    query: (lease) =>
      `SELECT jsonb_strip_nulls(to_jsonb(p)-'leaseId') FROM lease_checkout_plans p WHERE p."leaseId"=${lease}.id`,
  })
  checkoutPlan?: LeaseCheckoutPlanDto | null;

  /** 最初签署的固定租期到期日，续约及转不定期时永久保留。 */
  @Column({ type: 'date', nullable: true })
  signedEndDate?: Date | null;

  /** 自动续租前的原结束日（留痕；重新设定结束日时清空） */
  @Column({ type: 'date', nullable: true })
  originalEndDate: Date | null;

  /** 到期是否自动续租（默认开启；关闭后到期转为 EXPIRED 等待退租） */
  @Column({ default: true })
  autoRenew: boolean;

  /** 最近一次自动续租（转入不定期）的时间 */
  @Column({ type: 'timestamptz', nullable: true })
  autoRenewedAt?: Date | null;

  /**
   * 出账游标：下一个待出账的出账日（= startDate 对齐的周期序列日）。
   * null = 尚未收养：首次 billUpTo 时按序列首日（≥ 迁入 rentFrom）懒收养，无需数据回填。
   */
  @Column({ type: 'date', nullable: true })
  nextBillingDate?: Date | null;

  /** 每期租金 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  rentAmount: number;

  @Column({ type: 'enum', enum: RentCycle, default: RentCycle.MONTHLY })
  rentCycle: RentCycle;

  @Column({ type: 'int', default: 1 })
  paymentDay: number;

  @Column({ type: 'timestamptz', nullable: true })
  reservedUntil?: Date | null;

  /** 房租押金 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  depositAmount: number;

  /** 水费单价（元/吨） */
  @Column('decimal', {
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  waterUnitPrice: number;

  /** 电费单价（元/度） */
  @Column('decimal', {
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  powerUnitPrice: number;

  @Column({ type: 'enum', enum: LeaseStatus, default: LeaseStatus.DRAFT })
  status: LeaseStatus;

  /** 退租时间 */
  @Column({ type: 'timestamptz', nullable: true })
  terminatedAt?: Date | null;

  /** 备注 */
  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Room)
  @JoinColumn({ name: 'roomId' })
  room: Room;

  @ManyToOne(() => Tenant)
  @JoinColumn({ name: 'tenantId' })
  tenant: Tenant;

  @OneToMany(() => LeaseFee, (fee) => fee.lease)
  fees: LeaseFee[];

  @OneToMany(() => Deposit, (deposit) => deposit.lease)
  deposits: Deposit[];

  @OneToMany(() => LeaseContract, (contract) => contract.lease)
  contracts: LeaseContract[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
