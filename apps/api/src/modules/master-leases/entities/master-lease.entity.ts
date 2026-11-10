import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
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
import { OrganizationScopedEntity } from '../../../shared/database/organization-scoped.entity';

/** 拿房合同状态（与租约同构，RENEWED 为续租接替终态） */
export enum MasterLeaseStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  RENEWED = 'RENEWED',
  /** 终止中：强制清退任务执行期间仍占用公寓，禁止新合同 */
  TERMINATING = 'TERMINATING',
  TERMINATED = 'TERMINATED',
  VOID = 'VOID',
}

/** 「生效」= ACTIVE/EXPIRED：可续租、自动到期、周期出账（不含终止中） */
export const EFFECTIVE_MASTER_LEASE_STATUSES = [
  MasterLeaseStatus.ACTIVE,
  MasterLeaseStatus.EXPIRED,
];

/** 「占用公寓」= ACTIVE/EXPIRED/TERMINATING：参与公寓排他、禁止新合同 */
export const OCCUPYING_MASTER_LEASE_STATUSES = [
  MasterLeaseStatus.ACTIVE,
  MasterLeaseStatus.EXPIRED,
  MasterLeaseStatus.TERMINATING,
];

/** 房东侧水电结算方式：METERED=抄表结算，LANDLORD_BILL=房东直缴（实报实销，无需抄表） */
export enum UtilityBillingMode {
  METERED = 'METERED',
  LANDLORD_BILL = 'LANDLORD_BILL',
}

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

/** 拿房合同：二房东从房东处整租公寓的一段契约 */
@Entity('master_leases')
// 公寓排他：同一公寓同一时间最多一份生效拿房合同
@Index('IDX_master_leases_apartment_occupying', ['apartmentId'], {
  unique: true,
  where: "status IN ('ACTIVE','EXPIRED','TERMINATING')",
})
export class MasterLease extends OrganizationScopedEntity {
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

  /** 总表水费单价（付房东依据，与收租客单价分开存） */
  @Column('decimal', {
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  waterUnitPrice: number;

  /** 总表电费单价 */
  @Column('decimal', {
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  powerUnitPrice: number;

  /** 房东侧水电结算方式（房东直缴时单价仅作参考，应付按账单实报实销） */
  @Column({
    type: 'enum',
    enum: UtilityBillingMode,
    default: UtilityBillingMode.METERED,
  })
  utilityBillingMode: UtilityBillingMode;

  /**
   * 免租期天数（仅作展示/追溯，不参与计费；计费口径以 rentStartDate 为准，见 T1 决策）。
   * 兼容旧数据：rentStartDate 为空时按 startDate 起算。
   */
  @Column({ type: 'int', default: 0 })
  freeRentDays: number;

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
  @Column('jsonb', { default: '[]' })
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

  /** 约定交付日（YYYY-MM-DD 的 date） */
  @Column({ type: 'date', nullable: true })
  deliveryDate?: Date | null;

  /** 实际交付时间 */
  @Column({ type: 'timestamptz', nullable: true })
  deliveredAt?: Date | null;

  @Column({
    type: 'enum',
    enum: MasterLeaseStatus,
    default: MasterLeaseStatus.DRAFT,
  })
  status: MasterLeaseStatus;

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
