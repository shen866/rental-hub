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
  VirtualColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Apartment } from './apartment.entity';

/** 房间状态：记录是否进入经营、是否占用，以及是否退出经营。 */
export enum RoomStatus {
  PENDING_START = 'PENDING_START',
  VACANT = 'VACANT',
  OCCUPIED = 'OCCUPIED',
  PENDING_MOVE_IN = 'PENDING_MOVE_IN',
  PENDING_MOVE_OUT = 'PENDING_MOVE_OUT',
  EXITED = 'EXITED',
}

export const HELD_ROOM_STATUSES = [
  RoomStatus.OCCUPIED,
  RoomStatus.PENDING_MOVE_IN,
  RoomStatus.PENDING_MOVE_OUT,
];

export enum RoomRentalStatus {
  PENDING_MOVE_IN = 'PENDING_MOVE_IN',
  PENDING_MOVE_OUT = 'PENDING_MOVE_OUT',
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
  /** 有生效中的定金预订时在房态视图显示标记。 */
  @ApiPropertyOptional({ type: Boolean })
  hasOpenBooking?: boolean;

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

  /** 挂牌户型，未设置时按已有室厅卫数量展示。 */
  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'varchar', length: 32, nullable: true })
  layout?: string | null;

  @ApiProperty({ type: String, nullable: true })
  @Column({ type: 'varchar', length: 16, nullable: true })
  direction?: string | null;

  /** 面积（平方米） */
  @Column('decimal', {
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  area?: number | null;

  /** 配套家具家电 */
  @VirtualColumn({
    type: 'text',
    query: (room) =>
      `ARRAY(SELECT name FROM room_furnishings WHERE "roomId"=${room}.id ORDER BY position)`,
  })
  furnishings: string[];

  @Column({ type: 'enum', enum: RoomStatus, default: RoomStatus.VACANT })
  status: RoomStatus;

  /** 自动入住或已结算换房的交接日。普通退租意向须现场结算，不设置自动交接日。 */
  @Column({ type: 'date', nullable: true })
  handoverOn?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  vacantSince?: Date | null;

  @VirtualColumn({
    type: 'numeric',
    transformer: decimalTransformer,
    query: (room) =>
      `SELECT a."roomCostShare" FROM apartments a WHERE a.id=${room}."apartmentId"`,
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
