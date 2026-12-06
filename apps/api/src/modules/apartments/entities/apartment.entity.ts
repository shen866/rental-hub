import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  ForeignKey,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Room } from './room.entity';

/** 公寓使用权随拿房合同生效、到期和终止变化。 */
export enum ApartmentStatus {
  /** 尚无生效拿房合同，可维护房间评估收益。 */
  PREPARING = 'PREPARING',
  /** 合同期内，可正常出租。 */
  OPERATING = 'OPERATING',
  /** 合同已到期，保留现有租客和账务，等待续租或退房。 */
  PENDING = 'PENDING',
  /** 拿房合同已终止并完成清算。 */
  CLOSED = 'CLOSED',
}

/** 允许维护房间的公寓状态。 */
export const EDITABLE_APARTMENT_STATUSES = [
  ApartmentStatus.PREPARING,
  ApartmentStatus.OPERATING,
];

/** 允许新增出租的公寓状态。 */
export const RENTABLE_APARTMENT_STATUSES = [ApartmentStatus.OPERATING];

/** 公寓：组织下管理的一栋/一处物业 */
@Entity('apartments')
@ForeignKey(
  'master_leases',
  ['currentMasterLeaseId', 'id'],
  ['id', 'apartmentId'],
  { name: 'fk_apartment_current_contract' },
)
// 迁入建档编号批内/跨批次唯一（不区分大小写由查询侧 LOWER 保证），软删后可复用编号
@Index('uq_apartments_code', ['code'], {
  unique: true,
  where: '"code" IS NOT NULL AND "deletedAt" IS NULL',
})
export class Apartment {
  /** 当前管理合同的业主联系电话，供现场联络。 */
  landlordContact?: { id: string; name: string; phone: string | null };
  /** 当前存在影响出租的未完成工单，不改变经营状态；字段名保留兼容。 */
  @ApiPropertyOptional()
  isRenovating?: boolean;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  /** 迁入建档编号：数据迁入时写入，作为跨工作表与跨批次的公寓关联键 */
  @Column({ type: 'varchar', nullable: true })
  code?: string | null;

  @Column()
  address: string;

  /** 新签租约默认水费（元/吨），未设置时由经办人填写。 */
  @ApiPropertyOptional({ type: Number, nullable: true })
  @Column('decimal', {
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  defaultWaterUnitPrice?: number | null;

  /** 新签租约默认电费（元/度），未设置时由经办人填写。 */
  @ApiPropertyOptional({ type: Number, nullable: true })
  @Column('decimal', {
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  defaultPowerUnitPrice?: number | null;

  /** 当前生效的拿房合同（由 masterLease.activate 写入、terminate 清空） */
  @Column({ type: 'uuid', nullable: true })
  currentMasterLeaseId?: string | null;

  @Column({ type: 'int', nullable: true })
  floors?: number | null;

  @Column({
    type: 'enum',
    enum: ApartmentStatus,
    default: ApartmentStatus.PREPARING,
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
