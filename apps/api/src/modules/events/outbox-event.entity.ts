import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Outbox 事件投递状态 */
export enum OutboxStatus {
  /** 待投递（含失败待重试） */
  PENDING = 'PENDING',
  /** 已投递到进程内总线 */
  DISPATCHED = 'DISPATCHED',
  /** 重试耗尽，等待人工补投 */
  FAILED = 'FAILED',
}

/**
 * Outbox 事件表（ADR-002）：域事件与业务变更在同一事务内落库，
 * 由 OutboxDispatcher 轮询投递到进程内总线，保证「事件不丢」。
 */
@Entity('outbox_events')
@Index(['status', 'createdAt'])
export class OutboxEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 事件类型（见 domain-event.ts 的 DomainEventType） */
  @Column()
  eventType: string;

  /** 聚合类型（lease / master-lease / bill / payment / checkout / deposit） */
  @Column()
  aggregateType: string;

  /** 聚合根 ID */
  @Column()
  aggregateId: string;

  /** 事件负载（jsonb） */
  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Column({ type: 'enum', enum: OutboxStatus, default: OutboxStatus.PENDING })
  status: OutboxStatus;

  /** 已尝试投递次数 */
  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'timestamptz', nullable: true })
  dispatchedAt: Date | null;

  /** 最近一次投递错误信息 */
  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
