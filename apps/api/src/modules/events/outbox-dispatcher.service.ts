import {
  businessContext,
  runningApartments,
  systemContext,
} from '../../shared/database/business-context';
import { diagnostic } from '../../common/utils/diagnostic';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { DataSource, MoreThanOrEqual, type EntityManager } from 'typeorm';
import type { FailedEventDto } from './failed-event.dto';
import { DomainEventBus } from './domain-event-bus.service';
import { OutboxEvent, OutboxStatus } from './outbox-event.entity';

/**
 * Outbox 派发器（ADR-002）：
 * 轮询领取 PENDING / FAILED（未达上限）事件，投递到进程内总线，
 * 成功后标记 DISPATCHED；失败则 attempts+1（达上限标记 FAILED，等待人工补投）。
 *
 * - 启动清扫：崩溃恢复，遗留事件立即补投；
 * - 定时轮询：3s 一次，保证「事务提交后由后台进程投递」；
 * - 同一进程内互斥（delivering 标志）+ FOR UPDATE 行锁，避免重复领取。
 */
@Injectable()
export class OutboxDispatcher
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  static readonly MAX_ATTEMPTS = 5;
  static readonly POLL_INTERVAL_MS = 3000;

  private readonly logger = new Logger(OutboxDispatcher.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private delivering = false;
  private inFlight: Promise<unknown> | null = null;

  constructor(
    private readonly dataSource: DataSource,
    private readonly bus: DomainEventBus,
  ) {}

  onApplicationBootstrap(): void {
    // 崩溃恢复：启动即清扫一次遗留事件（不阻塞启动，失败仅记录）
    this.scheduleDispatch();
    this.timer = setInterval(
      () => this.scheduleDispatch(),
      OutboxDispatcher.POLL_INTERVAL_MS,
    );
    this.timer.unref?.();
  }

  /** 应用关闭钩子：停掉轮询定时器，并等待进行中的投递完成（避免访问已销毁资源） */
  async onApplicationShutdown(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    // 等待正在进行的投递完成，避免应用关闭后仍访问已销毁的 DataSource
    if (this.inFlight) {
      try {
        await this.inFlight;
      } catch {
        // 错误已在 dispatchPending 内部记录
      }
      this.inFlight = null;
    }
  }

  /** 领取并投递一批待派发事件，返回成功投递条数（测试可显式调用并 await） */
  async dispatchPending(batchSize = 100): Promise<number> {
    if (this.delivering) return 0;
    this.delivering = true;
    try {
      const scope = businessContext.getStore();
      const apartments = await runningApartments(this.dataSource.manager);
      let count = 0;
      for (const row of apartments) {
        if (scope && scope.apartmentId !== row.apartmentId) continue;
        try {
          const context = systemContext(row.apartmentId, row.accessVersion);
          count += await businessContext.run(context, () =>
            this.dispatchApartment(context, batchSize),
          );
        } catch (error) {
          this.logger.error(row.apartmentId + ' ' + diagnostic(error));
        }
      }
      return count;
    } finally {
      this.delivering = false;
    }
  }

  /** 领取期间释放连接供订阅者使用。每次写入都核对领取令牌，进程中断后允许超时接管。 */
  private async dispatchApartment(
    context: ReturnType<typeof systemContext>,
    batchSize: number,
  ) {
    const [claim] = await this.dataSource.query<{ id: string }[]>(
      `
      INSERT INTO apartment_dispatch_claims ("claimedUntil")
      SELECT now()+interval '5 minutes' WHERE EXISTS(
        SELECT FROM outbox_events WHERE status IN ('PENDING','FAILED') AND attempts<$1)
      ON CONFLICT ("scopeId") DO UPDATE SET id=excluded.id,"claimedUntil"=excluded."claimedUntil"
        WHERE apartment_dispatch_claims."claimedUntil" < now()
      RETURNING id`,
      [OutboxDispatcher.MAX_ATTEMPTS],
    );
    if (!claim) return 0;
    try {
      return await businessContext.run(
        {
          ...context,
          authorizeAndBind: async (manager) => {
            await context.authorizeAndBind(manager);
            const rows = await manager.query<unknown[]>(
              'SELECT 1 FROM apartment_dispatch_claims WHERE id=$1 AND "claimedUntil">now() FOR SHARE',
              [claim.id],
            );
            if (!rows.length) throw new Error('事件派发领取已过期');
          },
        },
        () => this.deliverBatch(batchSize),
      );
    } finally {
      await this.dataSource.query(
        'DELETE FROM apartment_dispatch_claims WHERE id=$1',
        [claim.id],
      );
    }
  }

  /** 逐条派发，失败时保持其他事件可继续处理。 */
  private async deliverBatch(batchSize: number) {
    const pending = await this.claimPending(batchSize);
    const start = Date.now();
    let delivered = 0;
    for (const event of pending) {
      try {
        await this.deliver(event);
        delivered += 1;
      } catch (error) {
        // deliver 内部已更新行状态，此处仅记录
        this.logger.error(
          `Outbox 事件 ${event.id}（${event.eventType}）投递失败 attempt=${event.attempts + 1} reason=${diagnostic(error)}`,
        );
      }
    }
    if (pending.length)
      this.logger.log(
        `Outbox 投递 count=${pending.length} delivered=${delivered} failed=${pending.length - delivered} durationMs=${Date.now() - start}`,
      );
    return delivered;
  }

  /** 平台只读视图不包含事件负载和业务对象编号。 */
  failedEvents() {
    return this.dataSource.query<FailedEventDto[]>(
      `
      SELECT e.id,e."apartmentId",e."eventType",e.attempts,e."lastError",e."createdAt",
        a.name AS "apartmentName", x.suspended
      FROM platform_failed_events e JOIN apartment_access x USING ("apartmentId")
      JOIN apartment_directory a ON a.id=e."apartmentId"
      WHERE e.attempts >= $1 ORDER BY e."createdAt" DESC,e.id
    `,
      [OutboxDispatcher.MAX_ATTEMPTS],
    );
  }

  /** 人工重放耗尽事件：重置本轮预算并保留 lastError 供追溯。 */
  async replayFailed(
    eventId: string,
    authorizeAndBind: (manager: EntityManager) => Promise<void>,
  ): Promise<OutboxEvent> {
    const replayed = await this.dataSource.transaction(async (manager) => {
      await authorizeAndBind(manager);
      const repository = manager.getRepository(OutboxEvent);
      const claimed = await repository.update(
        {
          id: eventId,
          status: OutboxStatus.FAILED,
          attempts: MoreThanOrEqual(OutboxDispatcher.MAX_ATTEMPTS),
        },
        {
          status: OutboxStatus.PENDING,
          attempts: 0,
          dispatchedAt: null,
        },
      );
      if (!claimed.affected) {
        const current = await repository.findOneBy({ id: eventId });
        if (!current) throw new NotFoundException('事件不存在');
        throw new BadRequestException('仅投递失败的事件可以重放');
      }
      return repository.findOneByOrFail({ id: eventId });
    });
    this.scheduleDispatch();
    return replayed;
  }

  private scheduleDispatch(): void {
    const dispatch = this.dispatchPending().catch((error) =>
      this.logger.error(`Outbox 轮询派发失败 reason=${diagnostic(error)}`),
    );
    this.inFlight = this.inFlight
      ? Promise.all([this.inFlight, dispatch]).then(() => undefined)
      : dispatch;
  }

  /** 领取待投递事件（行锁防并发重复领取） */
  private claimPending(batchSize: number): Promise<OutboxEvent[]> {
    return this.dataSource.transaction((manager) =>
      manager
        .getRepository(OutboxEvent)
        .createQueryBuilder('event')
        .where('event.status IN (:...statuses)', {
          statuses: [OutboxStatus.PENDING, OutboxStatus.FAILED],
        })
        .andWhere('event.attempts < :max', {
          max: OutboxDispatcher.MAX_ATTEMPTS,
        })
        .orderBy('event.createdAt', 'ASC')
        .take(batchSize)
        .setLock('pessimistic_write')
        .getMany(),
    );
  }

  /** 投递单条：成功标记 DISPATCHED，失败 attempts+1（达上限 FAILED） */
  private async deliver(event: OutboxEvent): Promise<void> {
    const repository = this.dataSource.getRepository(OutboxEvent);
    try {
      await this.bus.deliver(event.eventType, event.payload, {
        eventId: event.id,
        eventType: event.eventType,
        occurredAt: event.createdAt,
      });
      await repository.update(event.id, {
        status: OutboxStatus.DISPATCHED,
        dispatchedAt: new Date(),
        attempts: event.attempts + 1,
        lastError: null,
      });
    } catch (error) {
      const attempts = event.attempts + 1;
      await repository.update(event.id, {
        attempts,
        status:
          attempts >= OutboxDispatcher.MAX_ATTEMPTS
            ? OutboxStatus.FAILED
            : OutboxStatus.PENDING,
        lastError: diagnostic(error),
      });
      throw error;
    }
  }
}
