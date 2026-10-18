import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { EventEmitter } from 'node:events';

/** 事件投递元信息（Outbox 行派生） */
export type DomainEventMeta = {
  eventId: string;
  eventType: string;
  /** 业务变更发生时间（outbox 行创建时间） */
  occurredAt: Date;
};

export type DomainEventHandler<T> = (
  payload: T,
  meta: DomainEventMeta,
) => void | Promise<void>;

/**
 * 进程内事件总线（ADR-002，轻量实现，等价 EventEmitter2）。
 *
 * 两种投递语义：
 * - deliver：Outbox 派发使用。任一订阅者抛错即中断并抛出，由派发器标记失败重试；
 * - publish：应用事件使用。订阅者异常仅记录，不影响其它订阅者与触发方。
 *
 * 订阅者必须幂等：Outbox 重试可能造成重复投递。
 */
@Injectable()
export class DomainEventBus implements OnApplicationShutdown {
  private readonly logger = new Logger(DomainEventBus.name);
  private readonly emitter = new EventEmitter();
  private readonly inFlight = new Set<Promise<unknown>>();

  constructor() {
    this.emitter.setMaxListeners(200);
  }

  async onApplicationShutdown(): Promise<void> {
    // 等待所有已启动的事件处理器完成，避免应用关闭后仍访问已销毁的 DataSource
    if (this.inFlight.size > 0) {
      await Promise.allSettled(Array.from(this.inFlight));
      this.inFlight.clear();
    }
  }

  /** 订阅事件，返回退订函数（组件销毁时调用，避免内存泄漏） */
  subscribe<T = unknown>(
    eventType: string,
    handler: DomainEventHandler<T>,
  ): () => void {
    const listener = (...args: unknown[]): Promise<void> => {
      const promise = Promise.resolve().then(() =>
        handler(args[0] as T, args[1] as DomainEventMeta),
      );
      this.inFlight.add(promise);
      return promise.finally(() => this.inFlight.delete(promise));
    };
    const registeredListener = listener as (...args: unknown[]) => void;
    this.emitter.on(eventType, registeredListener);
    return () => {
      this.emitter.off(eventType, registeredListener);
    };
  }

  /** 严格投递（Outbox 派发用）：任一订阅者抛错即中断并向上抛出 */
  async deliver<T>(
    eventType: string,
    payload: T,
    meta: DomainEventMeta,
  ): Promise<void> {
    const handlers = this.emitter.listeners(eventType) as Array<
      DomainEventHandler<T>
    >;
    for (const handler of handlers) {
      try {
        await handler(payload, meta);
      } catch (error) {
        this.logger.error(
          `域事件 ${eventType} 消费失败：${(error as Error).message}`,
          (error as Error).stack,
        );
        throw error;
      }
    }
  }

  /** 宽松发布（应用事件用）：订阅者异常仅记录，不向触发方抛出 */
  async publish<T>(eventType: string, payload: T): Promise<void> {
    const handlers = this.emitter.listeners(eventType) as Array<
      DomainEventHandler<T>
    >;
    for (const handler of handlers) {
      try {
        await handler(payload, {
          eventId: '',
          eventType,
          occurredAt: new Date(),
        });
      } catch (error) {
        this.logger.error(
          `应用事件 ${eventType} 消费失败：${(error as Error).message}`,
          (error as Error).stack,
        );
      }
    }
  }
}
