import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  VirtualColumn,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { Checkout } from '../../inspections/entities/checkout.entity';
import { TerminationReason } from '../../../shared/termination-reason.enum';

/** 原账单只核销剩余部分，撤销无现金结算时须恢复原抵扣和金额锁。 */
export class MergedCheckoutBill {
  billId: string;
  ref: string;
  name: string;
  amount: number;
  previousOffset: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  previousLock: string | null;
}

/** 清算单状态 */
export enum SettlementStatus {
  PENDING = 'PENDING',
  SETTLED = 'SETTLED',
  /** 已作废（允许重新结算生成新结算单，原单留痕） */
  VOID = 'VOID',
}

/**
 * 清算单（双侧共用）：清算时刻的只读快照，记录计算依据供追溯；
 * 不回写、不参与后续汇总，资金事实以流水为准。
 */
@Entity('settlements')
@Index('uq_current_checkout_settlement', ['checkoutId'], {
  unique: true,
  where: "status <> 'VOID'",
})
export class Settlement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  checkoutId: string;

  @ApiProperty({
    type: [MergedCheckoutBill],
    description: '本次合并结清的原账单余额',
  })
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  mergedBills: MergedCheckoutBill[];

  @VirtualColumn({
    type: 'uuid',
    query: (settlement) =>
      `SELECT c."leaseId" FROM checkouts c WHERE c.id=${settlement}."checkoutId"`,
  })
  leaseId?: string | null;

  @VirtualColumn({
    type: 'uuid',
    query: (settlement) =>
      `SELECT c."masterLeaseId" FROM checkouts c WHERE c.id=${settlement}."checkoutId"`,
  })
  masterLeaseId?: string | null;

  /** 租金结算模式；历史及房东结算为空 */
  @Column({ type: 'varchar', nullable: true })
  rentSettlementMode: RentSettlementMode | null;

  /** 独立日租价 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  dailyRent: number | null;

  @Column({ type: 'date', nullable: true })
  dailyRentStartDate: Date | null;

  /** 实际按日计费天数（含退租日） */
  @Column({ type: 'integer', default: 0 })
  dailyRentDays: number;

  /** 本次租金调整净额；负数为冲减应收（多退） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  rentAdjustmentAmount: number;

  /** 结算账单轧差净额：正数=租客补收，负数=退付租客 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  settlementNetAmount: number;

  /** 退租发起方式；历史记录及未填写的到期退租为空 */
  @Column({ type: 'varchar', nullable: true })
  terminationReason: TerminationReason | null;

  /** 结算时是否提前退租；历史记录及拿房退房为空 */
  @Column({ type: 'boolean', nullable: true })
  isEarly: boolean | null;

  /** 原始签约期限快照，后续续约不会覆盖。 */
  @Column({ type: 'date', nullable: true })
  signedEndDate?: Date | null;

  /** 本次结算判断提前解约责任所依据的约定期限。 */
  @Column({ type: 'date', nullable: true })
  liabilityEndDate?: Date | null;

  /** 租客违约金（合同房租押金等额，已计入未结账单，不含钥匙押金） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  tenantPenaltyAmount: number;

  /** 房东应另付租客的违约赔偿，独立于押金退款，不代表已支付 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  landlordCompensationAmount: number;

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

  /** 押金抵扣额：房东侧被扣；租客侧恒为 0（退租不再抵扣，扣减在结算账单轧差中体现） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  depositAppliedAmount: number;

  /** 应退押金（按已收押金全额退付，违约扣减体现在结算账单正项） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  depositReturnedAmount: number;

  /** 退租后仍需收取合计：周期账单未收余额 + 结算账单正净额（租客侧）/ 二房东补付（房东侧） */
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

  /** 作废时间（status=VOID 时有值） */
  @Column({ type: 'timestamptz', nullable: true })
  voidedAt?: Date | null;

  /** 作废原因（必填留痕） */
  @Column({ type: 'text', nullable: true })
  voidReason?: string | null;

  @ManyToOne(() => Checkout)
  @JoinColumn({ name: 'checkoutId' })
  checkout: Checkout;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
