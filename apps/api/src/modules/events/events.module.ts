import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DomainEventBus } from './domain-event-bus.service';
import { EventAuditListener } from './event-audit-listener.service';
import { OutboxDispatcher } from './outbox-dispatcher.service';
import { OutboxEvent } from './outbox-event.entity';
import { OutboxPublisher } from './outbox-publisher.service';
import { OutboxController } from './outbox.controller';

/**
 * 域事件基础设施（ADR-002）：
 * 进程内事件总线 + Outbox 表（同事务写入，轮询派发）。
 * 全局模块：各业务模块可直接注入 OutboxPublisher / DomainEventBus。
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([OutboxEvent])],
  controllers: [OutboxController],
  providers: [
    DomainEventBus,
    OutboxPublisher,
    OutboxDispatcher,
    EventAuditListener,
  ],
  exports: [DomainEventBus, OutboxPublisher],
})
export class EventsModule {}
