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

/** 拿房合同状态（与租约同构，RENEWED 为续租接替终态） */
export enum MasterLeaseStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  RENEWED = 'RENEWED',
  TERMINATED = 'TERMINATED',
}

/** 「生效」= ACTIVE/EXPIRED：占用公寓、参与排他 */
export const EFFECTIVE_MASTER_LEASE_STATUSES = [
  MasterLeaseStatus.ACTIVE,
  MasterLeaseStatus.EXPIRED,
];

/** 拿房合同：二房东从房东处整租公寓的一段契约 */
@Entity('master_leases')
@Index(['organizationId', 'status'])
// 公寓排他：同一公寓同一时间最多一份生效拿房合同
@Index(['apartmentId'], {
  unique: true,
  where: "status IN ('ACTIVE','EXPIRED')",
})
export class MasterLease {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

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

  /** 免租期天数（只作用首期，超额结转下期，见 §5.5） */
  @Column({ type: 'int', default: 0 })
  freeRentDays: number;

  /** 每周期递增比例 */
  @Column('decimal', {
    precision: 10,
    scale: 4,
    default: 0,
    transformer: decimalTransformer,
  })
  escalationRate: number;

  /** 递增起始周期（1 起计） */
  @Column({ type: 'int', default: 1 })
  escalationStartCycle: number;

  @Column({ type: 'date' })
  startDate: Date;

  @Column({ type: 'date' })
  endDate: Date;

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
