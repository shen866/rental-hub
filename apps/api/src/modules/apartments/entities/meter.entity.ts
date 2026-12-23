import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import {
  Column,
  VirtualColumn,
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
import { Apartment } from './apartment.entity';
import { Room } from './room.entity';

/** 表计类型（v1 不含燃气） */
export enum MeterType {
  WATER = 'WATER',
  POWER = 'POWER',
}

/** 表计范围：分表（房间）/ 总表（公寓） */
export enum MeterScope {
  ROOM = 'ROOM',
  APARTMENT = 'APARTMENT',
}

/** 表计：分表与总表统一建模，靠 scope 区分 */
@Entity('meters')
// 同一房间/公寓同一类型最多一块在用表计（软删后可重建），防止并发按需创建出重复表计
@Index('uq_meters_room_type', ['roomId', 'type'], {
  unique: true,
  where: '"deletedAt" IS NULL AND "roomId" IS NOT NULL',
})
@Index('uq_meters_apartment_type', ['apartmentId', 'type'], {
  unique: true,
  where: '"deletedAt" IS NULL AND "apartmentId" IS NOT NULL',
})
export class Meter {
  @Column({ type: 'date', nullable: true }) initialDate?: string;
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @VirtualColumn({
    type: 'text',
    query: (meter) =>
      `CASE WHEN ${meter}."roomId" IS NULL THEN 'APARTMENT' ELSE 'ROOM' END`,
  })
  scope: MeterScope;

  @Column({ type: 'enum', enum: MeterType })
  type: MeterType;

  /** scope=ROOM 时有值 */
  @Column({ type: 'varchar', nullable: true })
  roomId?: string | null;

  /** scope=APARTMENT 时有值 */
  @Column({ type: 'varchar', nullable: true })
  apartmentId?: string | null;

  /** 表号 */
  @Column()
  code: string;

  /** 仅保留历史倍率供审计，不读取、不参与计费。 */
  @ApiHideProperty()
  @Column('decimal', {
    precision: 10,
    scale: 3,
    default: 1,
    select: false,
    transformer: decimalTransformer,
  })
  multiplier: number;

  /** 有记录的初始表盘读数，未知时为空。 */
  @ApiProperty({ type: Number, nullable: true })
  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  initialValue: number | null;

  @ManyToOne(() => Room, { nullable: true })
  @JoinColumn({ name: 'roomId' })
  room?: Room | null;

  @ManyToOne(() => Apartment, { nullable: true })
  @JoinColumn({ name: 'apartmentId' })
  apartment?: Apartment | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt?: Date | null;
}
