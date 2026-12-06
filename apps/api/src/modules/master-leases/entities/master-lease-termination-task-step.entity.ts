import {
  Column,
  CreateDateColumn,
  Entity,
  VirtualColumn,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { MasterLeaseTerminationTask } from './master-lease-termination-task.entity';

/** 单步状态：PENDING/RUNNING/SUCCEEDED/FAILED/SKIPPED（不适用或已完成） */
export enum MasterLeaseTerminationStepStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  SKIPPED = 'SKIPPED',
}

/** 步骤类型：逐租约退租 / 拿房合同终止 */
export enum MasterLeaseTerminationStepType {
  LEASE = 'LEASE',
  MASTER_LEASE = 'MASTER_LEASE',
}

/**
 * 强制清退任务步骤：每个租约一行，最后一行是拿房合同终止。
 * stepKey 稳定（lease:<id> / master-lease），唯一约束保证重试不重复建步。
 */
@Entity('master_lease_termination_task_steps')
export class MasterLeaseTerminationTaskStep {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  taskId: string;

  /** 稳定步骤标识：lease:<leaseId> 或 master-lease */
  @VirtualColumn({
    type: 'text',
    query: (step) =>
      `COALESCE('lease:'||${step}."leaseId"::text,'master-lease')`,
  })
  stepKey: string;

  @VirtualColumn({
    type: 'text',
    query: (step) =>
      `CASE WHEN ${step}."leaseId" IS NULL THEN 'MASTER_LEASE' ELSE 'LEASE' END`,
  })
  stepType: MasterLeaseTerminationStepType;

  @Column({ type: 'uuid', nullable: true })
  leaseId?: string | null;

  /** 房间号快照，供进度展示 */
  @Column({ type: 'varchar', nullable: true })
  roomNo?: string | null;

  @Column({
    type: 'enum',
    enum: MasterLeaseTerminationStepStatus,
    default: MasterLeaseTerminationStepStatus.PENDING,
  })
  status: MasterLeaseTerminationStepStatus;

  /** 该租约退租产生的验收单 id */
  @Column({ type: 'uuid', nullable: true })
  checkoutId?: string | null;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt?: Date | null;

  @ManyToOne(() => MasterLeaseTerminationTask, (task) => task.steps, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'taskId',
    foreignKeyConstraintName: 'FK_master_lease_termination_steps_task',
  })
  task: MasterLeaseTerminationTask;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
