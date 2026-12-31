import { ApiPropertyOptional } from '@nestjs/swagger';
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
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Room } from './room.entity';

/** 公寓使用权随拿房合同生效、到期和终止变化。 */
export enum ApartmentStatus {
  /** 尚未实际接管，可维护房间评估收益。 */
  PREPARING = 'PREPARING',
  /** 已实际接管且仍持有经营权。 */
  OPERATING = 'OPERATING',
  /** 拿房合同已终止并完成清算。 */
  CLOSED = 'CLOSED',
}

/** 允许维护房间的公寓状态。 */
export const EDITABLE_APARTMENT_STATUSES = [
  ApartmentStatus.PREPARING,
  ApartmentStatus.OPERATING,
];

/** 基础档案可写；经营状态、可签资格和当前承包关系为只读投影。 */
@Entity('apartment_overview')
// 迁入建档编号批内/跨批次唯一（不区分大小写由查询侧 LOWER 保证），软删后可复用编号
@Index('uq_apartments_code', ['code'], {
  unique: true,
  where: '"code" IS NOT NULL AND "deletedAt" IS NULL',
})
export class Apartment {
  /** 当前管理合同的业主联系电话，供现场联络。 */
  landlordContact?: { id: string; name: string | null; phone: string | null };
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

  @ApiPropertyOptional({ type: String, nullable: true })
  provinceCode?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  cityCode?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  countyCode?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  addressDetail?: string | null;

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

  /** 当前承包合同；到期且仍在管理时继续关联。 */
  @Column({ type: 'uuid', nullable: true, insert: false, update: false })
  currentMasterLeaseId?: string | null;

  @Column({ type: 'int', nullable: true })
  floors?: number | null;

  @Column({
    type: 'text',
    insert: false,
    update: false,
  })
  status: ApartmentStatus;

  @Column({ type: 'boolean', insert: false, update: false })
  canRent: boolean;

  @OneToMany(() => Room, (room) => room.apartment)
  rooms: Room[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
