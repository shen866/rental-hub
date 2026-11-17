import {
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
  REPORTED = 'REPORTED',
  ASSIGNED = 'ASSIGNED',
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum CostBearer {
  LANDLORD = 'LANDLORD',
  TENANT = 'TENANT',
}

@Entity('maintenance_work_orders')
export class WorkOrder {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  apartmentId: string;

  @Column({ type: 'enum', enum: WorkOrderType })
  type: WorkOrderType;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'varchar', nullable: true })
  assignee?: string | null;

  @Column({
    type: 'enum',
    enum: WorkOrderStatus,
    default: WorkOrderStatus.REPORTED,
  })
  status: WorkOrderStatus;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  cost: number;

  @Column({
    type: 'enum',
    enum: CostBearer,
    enumName: 'work_orders_costbearer_enum',
    nullable: true,
  })
  costBearer?: CostBearer | null;

  @Column({ type: 'uuid', nullable: true })
  expenseId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  billId?: string | null;

  @Column({ type: 'uuid' })
  createdById: string;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt?: Date | null;

  @Column({ type: 'date', nullable: true })
  startDate: string | null;

  @Column({ type: 'date', nullable: true })
  endDate: string | null;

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
