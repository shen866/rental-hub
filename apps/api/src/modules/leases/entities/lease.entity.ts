import { RentCycle } from '../../../shared/rent-cycle';
import { datedTermOn } from '../../../common/utils/dated-rates';
import { roundMoney } from '../../../common/utils/money.util';
import {
  cycleMonthsOn,
  cycleRentOn,
} from '../../../common/utils/billing-cycle';
export { CYCLE_MONTHS, RentCycle } from '../../../shared/rent-cycle';
import { RentChangeRecord } from '../../../shared/rent-change.dto';
import { ManagementHandover } from '../../master-leases/entities/management-handover.entity';
import type { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import {
  Check,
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
import { Deposit } from '../../deposit-accounts/entities/deposit.entity';
import { LeaseContract } from './lease-contract.entity';
import { LeaseFee } from './lease-fee.entity';

/** 合同从签约到结束的履约状态。 */
export enum LeaseStatus {
  ACTIVE = 'ACTIVE',
  TERMINATED = 'TERMINATED',
  EXPIRED = 'EXPIRED',
}

/** 升级前仍需处理或查阅的业务记录。新签约不使用此字段。 */
export enum LegacyLeaseStage {
  DRAFT = 'DRAFT',
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  PENDING_START = 'PENDING_START',
  TRANSFER_OUT = 'TRANSFER_OUT',
  TRANSFER_OUT_EARLY = 'TRANSFER_OUT_EARLY',
  VOID = 'VOID',
}

export const canVoidContract = (stage?: LegacyLeaseStage | null) =>
  stage === LegacyLeaseStage.DRAFT ||
  stage === LegacyLeaseStage.PENDING_PAYMENT;

export const TRANSFER_OUT_STAGES = [
  LegacyLeaseStage.TRANSFER_OUT,
  LegacyLeaseStage.TRANSFER_OUT_EARLY,
];

export const isHandedOver = (
  lease?: Pick<Lease, 'managementHandoverId'> | null,
) => !!lease?.managementHandoverId;

export const isOpenEndedLease = (lease: { endDate: Date | null }) =>
  lease.endDate === null;

/** 现场业务须同时核对本租约的占用和历史已结算交接。 */
export const canSettleLease = (lease: Lease) =>
  (lease.status === LeaseStatus.ACTIVE ||
    lease.status === LeaseStatus.EXPIRED) &&
  !lease.terminatedAt &&
  !lease.legacyStage;

/** 租约：房间与租客之间的一段租赁关系 */
@Entity('leases')
@Check(
  'chk_lease_contract_status',
  "status IN ('ACTIVE','TERMINATED','EXPIRED')",
)
@Index('idx_lease_master_contract', ['masterLeaseId'])
@Index(['roomId', 'status'])
// 房间排他：同一房间同一时间最多一份生效租约（含到期未退仍占用者）
@Index('uq_leases_room_active', ['roomId'], {
  unique: true,
  where: '"occupiesRoom" AND "deletedAt" IS NULL',
})
// 编号唯一：在用租约（未软删）内唯一，软删租约的编号不复用
@Index('uq_leases_ref', ['ref'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
export class Lease {
  /** 按生效日升序存放已登记的协商租金。 */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  rentChanges?: LeaseRentChangeRecord[];

  @ApiHideProperty()
  @Column({ type: 'varchar', nullable: true })
  legacyStage?: LegacyLeaseStage | null;

  /** 该租约是否仍持有房间。自然到期后须等清退或新约接续才解除占用。 */
  @Column({
    type: 'boolean',
    asExpression: `"terminatedAt" IS NULL AND status IN ('ACTIVE','EXPIRED')`,
    generatedType: 'STORED',
    insert: false,
    update: false,
  })
  occupiesRoom: boolean;

  @Index('uq_lease_renewed_from', {
    unique: true,
    where: '"renewedFromLeaseId" IS NOT NULL',
  })
  @ForeignKey(() => Lease, { name: 'fk_lease_renewed_from' })
  @Column({ type: 'uuid', nullable: true })
  renewedFromLeaseId?: string | null;

  /** 自动续住首期水电从原固定期最后一个账期的读数接续。 */
  @ApiHideProperty()
  @Column({ type: 'date', nullable: true })
  openingUsageFrom?: Date | null;

  @ForeignKey(() => ManagementHandover, {
    name: 'fk_lease_management_handover',
    deferrable: 'INITIALLY DEFERRED',
  })
  @Column({ type: 'uuid', nullable: true })
  managementHandoverId?: string | null;

  /** 换房新约关联原合同，两份合同的交接不可单独作废。 */
  @ApiHideProperty()
  @ForeignKey(() => Lease, { name: 'fk_leases_transfer_from' })
  @Index('uq_leases_transfer_from', {
    unique: true,
    where: '"transferFromLeaseId" IS NOT NULL',
  })
  @Column({ type: 'uuid', nullable: true })
  transferFromLeaseId?: string | null;

  /** 已登记的换房日，结算或取消后清空。 */
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @VirtualColumn({
    type: 'date',
    query: (lease) =>
      `SELECT "handoverDate" FROM lease_transfer_plans WHERE "leaseId"=${lease}.id`,
  })
  plannedTransferDate?: string | null;

  /** 意向目标房间，办结时重新校验可出租条件。 */
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @VirtualColumn({
    type: 'uuid',
    query: (lease) =>
      `SELECT "targetRoomId" FROM lease_transfer_plans WHERE "leaseId"=${lease}.id`,
  })
  plannedTransferRoomId?: string | null;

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
      `SELECT jsonb_strip_nulls(to_jsonb(p)-'leaseId'-'scopeId') FROM lease_checkout_plans p WHERE p."leaseId"=${lease}.id`,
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

  /** 首期已经出账后，更正起租日仅补差，后续仍沿用已出账的周期边界。 */
  @ApiHideProperty()
  @Column({ type: 'date', nullable: true })
  billingAnchorDate?: Date | null;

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

  @Column({ type: 'enum', enum: LeaseStatus, default: LeaseStatus.ACTIVE })
  status: LeaseStatus;

  /** 本租约占用结束的时间，包括退租、自动续住接替和交割。 */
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

export class LeaseAgreedFee {
  name: string;
  amount: number;
}

export class LeaseRentChangeRecord extends RentChangeRecord {
  autoRenew?: boolean;
  previousRentAmount?: number;
  previousDepositAmount?: number;
  recordedAt?: string;
  waterUnitPrice?: number;
  powerUnitPrice?: number;
  fees?: LeaseAgreedFee[];
}

/** 续约保留旧版本的计费记录，并仅向新版本携带尚未生效的协商条款。 */
export function rentChangesForVersion(
  lease: Pick<Lease, 'id' | 'termsVersionId' | 'rentChanges'>,
  versionId = lease.termsVersionId ?? lease.id,
) {
  return (lease.rentChanges ?? []).filter(
    (change) =>
      !change.cancelledAt && change.termsVersionIds?.includes(versionId),
  );
}

export function leaseRentOn(
  lease: Pick<
    Lease,
    'id' | 'termsVersionId' | 'rentChanges' | 'rentAmount' | 'rentCycle'
  >,
  day: string,
) {
  return cycleRentOn(
    day,
    lease.rentAmount,
    lease.rentCycle,
    rentChangesForVersion(lease),
  );
}

/** 换房结转及新合同统一取交接日有效的约定押金。 */
export function leaseDepositOn(lease: Lease, day: string | Date) {
  return datedTermOn(
    day,
    'depositAmount',
    lease.depositAmount,
    rentChangesForVersion(lease),
  );
}

/** 将存量合同的每期金额折为续约或换房时的月金额。 */
export function monthlyLeaseAmount(
  lease: Lease,
  date: string | Date,
  amount: number,
) {
  return roundMoney(
    amount / cycleMonthsOn(date, lease.rentCycle, rentChangesForVersion(lease)),
  );
}
