import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../shared/database/decimal.transformer';
import { Room } from '../../apartments/entities/room.entity';
import { OrganizationScopedEntity } from '../../../shared/database/organization-scoped.entity';

export enum WorkOrderType {
  REPAIR = 'REPAIR',
  CLEANING = 'CLEANING',
}

export enum WorkOrderStatus {
  REPORTED = 'REPORTED',
  ASSIGNED = 'ASSIGNED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum CostBearer {
  LANDLORD = 'LANDLORD',
  TENANT = 'TENANT',
}

@Entity('work_orders')
export class WorkOrder extends OrganizationScopedEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  roomId: string;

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

  @Column({ type: 'enum', enum: CostBearer, nullable: true })
  costBearer?: CostBearer | null;

  @Column({ type: 'uuid', nullable: true })
  expenseId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  billId?: string | null;

  @Column({ type: 'uuid' })
  createdById: string;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt?: Date | null;

  @ManyToOne(() => Room)
  @JoinColumn({ name: 'roomId' })
  room: Room;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
