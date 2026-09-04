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
import { Room } from '../../apartments/entities/room.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { Deposit } from './deposit.entity';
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
  ACTIVE = 'ACTIVE',
  TERMINATED = 'TERMINATED',
  EXPIRED = 'EXPIRED',
  RENEWED = 'RENEWED',
}

/** 「生效」= ACTIVE/EXPIRED：占用房间、参与排他（§4.1） */
export const EFFECTIVE_LEASE_STATUSES = [
  LeaseStatus.ACTIVE,
  LeaseStatus.EXPIRED,
];

/** 租约：房间与租客之间的一段租赁关系 */
@Entity('leases')
@Index(['roomId', 'status'])
// 房间排他：同一房间同一时间最多一份生效租约（含到期未退仍占用者）
@Index(['roomId'], {
  unique: true,
  where: "status IN ('ACTIVE','EXPIRED')",
})
export class Lease {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  roomId: string;

  @Column()
  tenantId: string;

  /** 起止日期（UTC 零点的日期） */
  @Column({ type: 'date' })
  startDate: Date;

  @Column({ type: 'date' })
  endDate: Date;

  /** 每期租金 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  rentAmount: number;

  @Column({ type: 'enum', enum: RentCycle, default: RentCycle.MONTHLY })
  rentCycle: RentCycle;

  /** 房租押金 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  depositAmount: number;

  /** 钥匙押金 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  keyDepositAmount: number;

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

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
