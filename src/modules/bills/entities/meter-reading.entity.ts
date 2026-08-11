import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Room } from '../../apartments/entities/room.entity';
import { Lease } from '../../leases/entities/lease.entity';

/** 表计类型 */
export enum MeterType {
  WATER = 'WATER',
  POWER = 'POWER',
}

/** 水电抄表读数 */
@Entity('meter_readings')
@Index(['organizationId', 'roomId', 'meterType', 'readingDate'])
@Index(['leaseId', 'meterType', 'readingDate'])
export class MeterReading {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  organizationId: string;

  @Column()
  roomId: string;

  /** 读数归属的租约（初始读数可能为空） */
  @Column({ type: 'varchar', nullable: true })
  leaseId?: string | null;

  @Column({ type: 'enum', enum: MeterType })
  meterType: MeterType;

  /** 抄表日期（UTC 零点） */
  @Column({ type: 'date' })
  readingDate: Date;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  value: number;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;

  @ManyToOne(() => Room)
  @JoinColumn({ name: 'roomId' })
  room: Room;

  @ManyToOne(() => Lease, { nullable: true })
  @JoinColumn({ name: 'leaseId' })
  lease?: Lease | null;

  @CreateDateColumn()
  createdAt: Date;
}
