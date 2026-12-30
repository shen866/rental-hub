import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { Room } from '../../apartments/entities/room.entity';

export enum WorkOrderType {
  REPAIR = 'REPAIR',
  CLEANING = 'CLEANING',
  RENOVATION = 'RENOVATION',
}

export enum WorkOrderStatus {
  IN_PROGRESS = 'IN_PROGRESS',
  PENDING_ACCEPTANCE = 'PENDING_ACCEPTANCE',
  COMPLETED = 'COMPLETED',
}

@Entity('maintenance_work_orders')
@Check(
  'chk_work_order_cost',
  "(cost IS NULL OR cost>=0) AND (status='IN_PROGRESS' OR cost IS NOT NULL)",
)
export class WorkOrder {
  @Column({ type: 'jsonb', default: [] }) assignments: {
    at: string;
    name: string;
  }[];
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  apartmentId: string;

  @Column({ type: 'enum', enum: WorkOrderType })
  type: WorkOrderType;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'uuid', nullable: true })
  assigneeId?: string | null;

  @Column({ type: 'varchar', nullable: true })
  assignee?: string | null;

  @Column({
    type: 'enum',
    enum: WorkOrderStatus,
    default: WorkOrderStatus.IN_PROGRESS,
  })
  status: WorkOrderStatus;

  @Column({ type: 'boolean', default: false })
  affectsRental: boolean;

  @Column({ type: 'timestamptz' })
  expectedCompletionAt: Date;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  cost: number | null;

  @Column({ type: 'uuid' })
  createdById: string;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt?: Date | null;

  @Column({ type: 'uuid', nullable: true })
  acceptedById?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  acceptedAt?: Date | null;

  @ManyToOne(() => Apartment, { nullable: false })
  @JoinColumn({ name: 'apartmentId' })
  apartment: Apartment;

  @ManyToMany(() => Room)
  @JoinTable({
    name: 'work_order_rooms',
    joinColumn: { name: 'workOrderId' },
    inverseJoinColumn: { name: 'roomId' },
  })
  rooms: Room[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
