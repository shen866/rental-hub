import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DomainEventBus, DomainEventMeta } from './domain-event-bus.service';
import { DomainEventType } from './domain-event';

/**
 * 域事件审计监听器（ADR-002 可观测性）：
 * 订阅全部域事件（以 DomainEventType 枚举为准），记录投递日志（含 eventId / 聚合信息），
 * 作为事件流审计与 Outbox 管线的端到端验证；R30 操作审计表落地后
 * 可在此处补充持久化，订阅逻辑不变。
 */
@Injectable()
export class EventAuditListener implements OnModuleInit {
  private readonly logger = new Logger(EventAuditListener.name);

  constructor(private readonly bus: DomainEventBus) {}

  onModuleInit(): void {
    const eventTypes = Object.values(DomainEventType);
    for (const eventType of eventTypes) {
      this.bus.subscribe(eventType, (payload, meta) => {
        this.audit(eventType, payload, meta);
      });
    }
  }

  private audit(
    eventType: string,
    payload: unknown,
    meta: DomainEventMeta,
  ): void {
    this.logger.log(
      `域事件投递 eventId=${meta.eventId} type=${eventType} occurredAt=${meta.occurredAt.toISOString()} payload=${JSON.stringify(payload)}`,
    );
  }
}
