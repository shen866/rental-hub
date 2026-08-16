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
@Index(['organizationId', 'scope'])
export class Meter {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  @Column({ type: 'enum', enum: MeterScope })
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

  /** 倍率 */
  @Column('decimal', {
    precision: 10,
    scale: 3,
    default: 1,
    transformer: decimalTransformer,
  })
  multiplier: number;

  /** 初始读数 */
  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  initialValue: number;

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
