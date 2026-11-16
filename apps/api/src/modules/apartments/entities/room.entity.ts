import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Apartment } from './apartment.entity';

/** 房间状态：区分合同生效、租客占用、装修可租性与退租整备。 */
export enum RoomStatus {
  PENDING_START = 'PENDING_START',
  VACANT = 'VACANT',
  RESERVED = 'RESERVED',
  OCCUPIED = 'OCCUPIED',
  PREPARING = 'PREPARING',
  RENOVATING = 'RENOVATING',
  EXITED = 'EXITED',
}

export enum RoomRentalStatus {
  RENTED = 'RENTED',
  UNRENTED = 'UNRENTED',
}
export enum RoomMaintenanceStatus {
  MAINTENANCE = 'MAINTENANCE',
  NONE = 'NONE',
}

/** 房间：公寓内可出租的最小单元 */
@Entity('rooms')
@Unique(['apartmentId', 'roomNo'])
@Check(
  'CHK_rooms_non_negative_counts',
  '"bedroomCount" >= 0 AND "bathroomCount" >= 0 AND "livingRoomCount" >= 0',
)
export class Room {
  @ApiPropertyOptional({ enum: RoomRentalStatus })
  rentalStatus?: RoomRentalStatus;

  @ApiPropertyOptional({ enum: RoomMaintenanceStatus })
  maintenanceStatus?: RoomMaintenanceStatus;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  apartmentId: string;

  @Column()
  roomNo: string;

  @Column({ type: 'int', nullable: true })
  floor?: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  @Column({ type: 'integer', nullable: true })
  bedroomCount: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  @Column({ type: 'integer', nullable: true })
  bathroomCount: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  @Column({ type: 'integer', nullable: true })
  livingRoomCount: number | null;

  /** 面积（平方米） */
  @Column('decimal', {
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  area?: number | null;

  /** 配套家具家电 */
  @Column('text', { array: true, default: '{}' })
  furnishings: string[];

  @Column({ type: 'enum', enum: RoomStatus, default: RoomStatus.VACANT })
  status: RoomStatus;

  @Column({ type: 'timestamptz', nullable: true })
  vacantSince?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  reservedUntil?: Date | null;

  @Column('decimal', {
    precision: 10,
    scale: 6,
    default: 1,
    transformer: decimalTransformer,
  })
  shareRatio: number;

  /** 由历史导入新建时记录批次；managedAt 为空时仅在导入模块可见。 */
  @Column({ type: 'varchar', nullable: true })
  importBatchId?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  managedAt?: Date | null;

  /** 挂牌目标价（定价参考与租金覆盖度预警基准，v1 无强校验） */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  targetRent?: number | null;

  @ManyToOne(() => Apartment, (apartment) => apartment.rooms, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'apartmentId' })
  apartment: Apartment;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
