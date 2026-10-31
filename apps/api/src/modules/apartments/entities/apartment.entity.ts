import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Room } from './room.entity';
import { OrganizationScopedEntity } from '../../../shared/database/organization-scoped.entity';

export enum PricingMode {
  UTILITY_MARGIN = 'UTILITY_MARGIN',
  MANAGEMENT_FEE = 'MANAGEMENT_FEE',
}

/** 公寓合同/交付生命周期状态 */
export enum ApartmentStatus {
  /** 草稿：仍在与房东协商，可维护房间评估收益，不能实际出租 */
  DRAFT = 'DRAFT',
  /** 待交付：拿房合同已生效，未到约定交付日 */
  PENDING_DELIVERY = 'PENDING_DELIVERY',
  /** 交付逾期：已到约定交付日但未完成交付 */
  DELIVERY_OVERDUE = 'DELIVERY_OVERDUE',
  /** 已交付：物业已完成交付，可正常出租/退租 */
  DELIVERED = 'DELIVERED',
  /** 已解约：拿房合同已终止并完成清算 */
  TERMINATED = 'TERMINATED',
}

/** 允许维护房间（增删改）的公寓状态 */
export const EDITABLE_APARTMENT_STATUSES = [
  ApartmentStatus.DRAFT,
  ApartmentStatus.PENDING_DELIVERY,
  ApartmentStatus.DELIVERY_OVERDUE,
  ApartmentStatus.DELIVERED,
];

/** 允许出租的公寓状态 */
export const RENTABLE_APARTMENT_STATUSES = [ApartmentStatus.DELIVERED];

/** 公寓：组织下管理的一栋/一处物业 */
@Entity('apartments')
// 迁入建档编号批内/跨批次唯一（不区分大小写由查询侧 LOWER 保证），软删后可复用编号
@Index('uq_apartments_code', ['code'], {
  unique: true,
  where: '"code" IS NOT NULL AND "deletedAt" IS NULL',
})
export class Apartment extends OrganizationScopedEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  /** 迁入建档编号：数据迁入时写入，作为跨工作表与跨批次的公寓关联键 */
  @Column({ type: 'varchar', nullable: true })
  code?: string | null;

  @Column()
  address: string;

  @Column({
    type: 'enum',
    enum: PricingMode,
    default: PricingMode.MANAGEMENT_FEE,
  })
  pricingMode: PricingMode;

  /** 当前生效的拿房合同（由 masterLease.activate 写入、terminate 清空） */
  @Column({ type: 'varchar', nullable: true })
  currentMasterLeaseId?: string | null;

  @Column({ type: 'int', nullable: true })
  floors?: number | null;

  @Column({
    type: 'enum',
    enum: ApartmentStatus,
    default: ApartmentStatus.DRAFT,
  })
  status: ApartmentStatus;

  @OneToMany(() => Room, (room) => room.apartment)
  rooms: Room[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
