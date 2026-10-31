import {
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
import { OrganizationScopedEntity } from '../../../shared/database/organization-scoped.entity';

/** 出租单元状态机 */
export enum RoomStatus {
  PENDING_HANDOVER = 'PENDING_HANDOVER',
  VACANT = 'VACANT',
  RESERVED = 'RESERVED',
  OCCUPIED = 'OCCUPIED',
  PREPARING = 'PREPARING',
  EXITED = 'EXITED',
}

/** 房间：公寓内可出租的最小单元 */
@Entity('rooms')
@Unique(['apartmentId', 'roomNo'])
export class Room extends OrganizationScopedEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  apartmentId: string;

  @Column()
  roomNo: string;

  @Column({ type: 'int', nullable: true })
  floor?: number | null;

  /** 户型描述，如「一室一厅」 */
  @Column()
  layout: string;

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
