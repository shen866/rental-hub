import { RentChangeRecord } from '../../../shared/rent-change.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  VirtualColumn,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Unique,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { Landlord } from '../../landlords/entities/landlord.entity';
import { RentCycle } from '../../leases/entities/lease.entity';

/** 线下签署后录入，仅区分生效、到期和终止。 */
export enum MasterLeaseStatus {
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  TERMINATED = 'TERMINATED',
}

/** 尚未终止的合同可补齐合同期内应付及办理结算。 */
export const EFFECTIVE_MASTER_LEASE_STATUSES = [
  MasterLeaseStatus.ACTIVE,
  MasterLeaseStatus.EXPIRED,
];

/** 生效合同占用公寓；到期后允许录入新合同。 */
export const OCCUPYING_MASTER_LEASE_STATUSES = [MasterLeaseStatus.ACTIVE];

/** 递增档位类型：RATE=按比例，AMOUNT=按金额（元/周期） */
export enum EscalationType {
  RATE = 'RATE',
  AMOUNT = 'AMOUNT',
}

/** 递增档位：到达起始周期当期生效，多档按 startCycle 升序依次应用（见 §5.5） */
export class MasterLeaseEscalation {
  /** 起始周期（1 起计） */
  startCycle: number;

  /** RATE=按比例，AMOUNT=按金额（元/周期） */
  type: EscalationType;

  /** RATE=比例（如 0.05），AMOUNT=金额（元） */
  value: number;
}

export class MasterLeaseRentPeriod {
  scheduledStart?: string;
  expenseId: string;
  /** 空日期代表原单所覆盖的租金已由更正冲回。 */
  start?: string;
  end?: string;
  dueDate?: string;
}

export class MasterLeaseRentCorrection {
  operatorId: string;
  previousDepositAmount?: number;
  depositAmount?: number;
  previousRentCycle?: RentCycle;
  rentCycle?: RentCycle;
  previousStartDate?: string;
  startDate?: string;
  previousEndDate?: string;
  endDate?: string;
  reason: string;
  before: number;
  after: number;
  previousPaymentDay: number;
  previousRentStartDate?: string;
  rentStartDate?: string;
  rentPeriods?: MasterLeaseRentPeriod[];
  previousEscalations?: MasterLeaseEscalation[];
  escalations?: MasterLeaseEscalation[];
  paymentDay: number;
  createdAt: string;
}

export class MasterLeaseRentChangeRecord extends RentChangeRecord {
  rentStartDate?: string;
  escalations?: MasterLeaseEscalation[];
}

/** 拿房合同：二房东从房东处整租公寓的一段契约 */
@Entity('master_leases')
@Unique('uq_master_lease_apartment', ['id', 'apartmentId'])
// 公寓排他：同一公寓同一时间最多一份生效拿房合同
@Index('IDX_master_leases_apartment_occupying', ['apartmentId'], {
  unique: true,
  where: 'status = \'ACTIVE\' OR "isTerminating" = true',
})
export class MasterLease {
  @Column({ type: 'jsonb', default: () => "'[]'" })
  rentCorrections?: MasterLeaseRentCorrection[];

  /** 按生效日升序存放已登记的协商租金。 */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  rentChanges?: MasterLeaseRentChangeRecord[];

  /** 实际确认接管时间。 */
  @Column({ name: 'deliveredAt', type: 'timestamptz', nullable: true })
  takenOverAt?: Date | null;

  @ApiPropertyOptional({ enum: ['RETURN', 'HANDOVER'], nullable: true })
  @Column({ type: 'text', nullable: true })
  exitMethod?: 'RETURN' | 'HANDOVER' | null;

  @ApiProperty({ enum: ['AWAITING_TAKEOVER', 'OPERATING', 'ENDED'] })
  @VirtualColumn({
    type: 'text',
    query: (m) => `SELECT CASE
    WHEN ${m}."terminatedAt" IS NOT NULL OR NOT EXISTS
      (SELECT 1 FROM apartment_management r WHERE r."currentMasterLeaseId"=${m}.id)
      THEN 'ENDED' WHEN ${m}."deliveredAt" IS NULL THEN 'AWAITING_TAKEOVER' ELSE 'OPERATING' END`,
  })
  performanceStatus: 'AWAITING_TAKEOVER' | 'OPERATING' | 'ENDED';

  @ApiProperty({ enum: ['NONE', 'PENDING', 'CLEARING', 'COMPLETED'] })
  @VirtualColumn({
    type: 'text',
    query: (
      m,
    ) => `SELECT CASE WHEN ${m}."terminatedAt" IS NOT NULL THEN 'COMPLETED'
    WHEN ${m}."isTerminating" THEN 'CLEARING' WHEN ${m}."exitMethod" IS NOT NULL THEN 'PENDING' ELSE 'NONE' END`,
  })
  exitProgress: 'NONE' | 'PENDING' | 'CLEARING' | 'COMPLETED';

  /** 后台清退任务进行中；这是操作进度，不是合同状态。 */
  @Column({ default: false })
  isTerminating: boolean;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 整租的公寓 */
  @Column()
  apartmentId: string;

  /** 房东 */
  @Column()
  landlordId: string;

  /** 整租租金（递增基数） */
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

  /** 付房东押金 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  depositAmount: number;

  /** 起收租日期（首个应付账期判定依据；其前不产生应付，缺省回退 startDate） */
  @Column({ type: 'date', nullable: true })
  rentStartDate?: Date | null;

  /**
   * 接管出账起点（仅由数据迁移「公寓迁入」写入）：其前不生成应付，缺省回退 rentStartDate；
   * 与 rentStartDate（免租业务）无关。接管后首期只含租金条目，不带接管前周期的总表水电。
   */
  @Column({ type: 'date', nullable: true })
  billingFromDate?: Date | null;

  /** 递增档位（多档按 startCycle 升序依次应用，见 §5.5） */
  @VirtualColumn({
    type: 'jsonb',
    query: (contract) =>
      `SELECT COALESCE(jsonb_agg(jsonb_build_object('startCycle', e."startCycle",'type',e.type,'value',e.value)
      ORDER BY e.position),'[]') FROM master_lease_escalations e WHERE e."masterLeaseId"=${contract}.id`,
  })
  escalations: MasterLeaseEscalation[];

  @Column({ type: 'date' })
  startDate: Date;

  /**
   * 出账游标：下一个待出账的出账日（首个应付账期自 rentStartDate 起算，与计费口径一致）。
   * null = 尚未收养：首次 billExpensesUpTo 时懒收养，无需数据回填。
   */
  @Column({ type: 'date', nullable: true })
  nextBillingDate?: Date | null;

  @Column({ type: 'date' })
  endDate: Date;

  @Column({
    type: 'enum',
    enum: MasterLeaseStatus,
    default: MasterLeaseStatus.ACTIVE,
  })
  status: MasterLeaseStatus;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  exitIncome?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  exitExpense?: number | null;

  /** 退房时间 */
  @Column({ type: 'timestamptz', nullable: true })
  terminatedAt?: Date | null;

  @ManyToOne(() => Apartment)
  @JoinColumn({ name: 'apartmentId' })
  apartment: Apartment;

  @ManyToOne(() => Landlord)
  @JoinColumn({ name: 'landlordId' })
  landlord: Landlord;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}

export function activeMasterRentChanges(
  lease: Pick<MasterLease, 'rentChanges'>,
) {
  return (lease.rentChanges ?? []).filter((change) => !change.cancelledAt);
}

/** 最近一次账期重划后的租金归期，兼容重划后正常生成的新应付。 */
export function correctedMasterRentPeriods(
  lease: Pick<MasterLease, 'rentCorrections'>,
) {
  return (
    lease.rentCorrections?.findLast((entry) => entry.rentPeriods)
      ?.rentPeriods ?? []
  );
}
