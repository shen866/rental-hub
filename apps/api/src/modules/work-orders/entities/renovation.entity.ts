import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Apartment } from '../../apartments/entities/apartment.entity';

export enum RenovationStatus {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

/** 装修工程独立于房间、公寓经营状态，仅影响指定房间与日期范围。 */
@Entity('renovations')
export class Renovation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  apartmentId: string;

  @Column({ type: 'uuid', array: true })
  roomIds: string[];

  @Column()
  title: string;

  @Column({ type: 'date' })
  startDate: Date;

  @Column({ type: 'date' })
  endDate: Date;

  @Column({
    type: 'enum',
    enum: RenovationStatus,
    default: RenovationStatus.PLANNED,
  })
  status: RenovationStatus;

  @Column({ type: 'uuid' })
  createdById: string;

  @ManyToOne(() => Apartment)
  @JoinColumn({ name: 'apartmentId' })
  apartment: Apartment;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
