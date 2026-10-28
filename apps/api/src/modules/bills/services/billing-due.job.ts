import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ApplicationEventType } from '../../events/domain-event';
import { DomainEventBus } from '../../events/domain-event-bus.service';

/**
 * 每日应收/应付出账触发（bills 域）：启动补跑一次，此后 00:05 发布
 * MonthlyBillingDue 应用事件，由 bills/expenses 的监听器各自执行生成。
 * 生命周期任务在 00:00/00:01 先完成合同到期分流。
 */
@Injectable()
export class BillingDueJob
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(BillingDueJob.name);
  private inFlight: Promise<void> | null = null;
  private shuttingDown = false;

  constructor(private readonly bus: DomainEventBus) {}

  onApplicationBootstrap(): void {
    void this.trigger('启动补跑');
  }

  @Cron('5 0 * * *', { timeZone: 'Asia/Shanghai' })
  async generateDaily(): Promise<void> {
    await this.trigger('每日定时');
  }

  async onApplicationShutdown(): Promise<void> {
    this.shuttingDown = true;
    await this.inFlight;
  }

  /** 串行执行出账触发；启动、定时与并发调用共享同一个在途任务 */
  private trigger(source: string): Promise<void> {
    if (this.shuttingDown) {
      this.logger.warn(`应用正在关闭，跳过${source}出账触发`);
      return Promise.resolve();
    }
    if (this.inFlight) {
      this.logger.log(`${source}出账触发与在途任务合并`);
      return this.inFlight;
    }

    const execution = this.publish(source);
    this.inFlight = execution;
    void execution.finally(() => {
      if (this.inFlight === execution) this.inFlight = null;
    });
    return execution;
  }

  private async publish(source: string): Promise<void> {
    try {
      await this.bus.publish(ApplicationEventType.MonthlyBillingDue, {
        triggeredAt: new Date(),
      });
      this.logger.log(`${source}出账触发事件已发布（billing.monthly.due）`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `${source}出账触发失败：${message}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
