import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { MasterLeaseTerminationTaskStep } from './master-lease-termination-task-step.entity';

/** 强制清退任务整体状态 */
export enum MasterLeaseTerminationTaskStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
}

/**
 * 拿房合同强制清退任务：任务创建即把合同置为 TERMINATING，
 * 后台执行器逐租约退租后再走普通拿房终止流程。
 */
@Entity('master_lease_termination_tasks')
// 同一拿房合同同时只能有一个未完成任务，防止重复点击创建并行清退
@Index('IDX_master_lease_termination_tasks_active', ['masterLeaseId'], {
  unique: true,
  where: "status IN ('PENDING','RUNNING')",
})
export class MasterLeaseTerminationTask {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  masterLeaseId: string;

  @Column({
    type: 'enum',
    enum: MasterLeaseTerminationTaskStatus,
    default: MasterLeaseTerminationTaskStatus.PENDING,
  })
  status: MasterLeaseTerminationTaskStatus;

  /** 当前执行步骤（展示用）：PREPARING / TERMINATING_LEASES / TERMINATING_MASTER_LEASE / DONE */
  @Column({ type: 'varchar', nullable: true })
  currentStep?: string | null;

  /** 原始请求快照，重试沿用 */
  @Column('jsonb')
  request: Record<string, unknown>;

  @Column({ type: 'uuid' })
  operatorId: string;

  @Column({ type: 'text', nullable: true })
  error?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt?: Date | null;

  /** 最终房东侧验收单/结算单 id */
  @Column({ type: 'uuid', nullable: true })
  checkoutId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  settlementId?: string | null;

  @OneToMany(() => MasterLeaseTerminationTaskStep, (step) => step.task)
  steps: MasterLeaseTerminationTaskStep[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
