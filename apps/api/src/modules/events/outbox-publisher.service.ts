import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { DomainEventPayload } from './domain-event';
import { OutboxEvent, OutboxStatus } from './outbox-event.entity';

export type RecordOutboxInput = {
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: DomainEventPayload;
};

/**
 * Outbox 发布器（ADR-002）：
 * 在调用方事务内写入 outbox_events 行，与业务变更同事务提交（不丢）；
 * 交付由 OutboxDispatcher 轮询投递到进程内总线，本类不直接触发投递。
 */
@Injectable()
export class OutboxPublisher {
  constructor(private readonly dataSource: DataSource) {}

  async record(
    input: RecordOutboxInput,
    manager?: EntityManager,
  ): Promise<OutboxEvent> {
    const repository = (manager ?? this.dataSource).getRepository(OutboxEvent);
    return repository.save(
      repository.create({
        ...input,
        status: OutboxStatus.PENDING,
        attempts: 0,
      }),
    );
  }
}
