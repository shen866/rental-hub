import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  BeforeApplicationShutdown,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { businessDateStart, dateKeyOf } from '../common/utils/date.util';
import { BillingEngineService } from '../modules/bills';
import { ExpenseEngineService } from '../modules/expenses';
import { LeaseContinuationService } from '../modules/accounting/lease-continuation.module';
import { LeaseLifecycleService } from '../modules/leases';
import { ExpireMasterLeasesService } from '../modules/master-leases';

@Injectable()
export class DailyBillingJob
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly logger = new Logger(DailyBillingJob.name);
  private readonly completed = new Set<string>();
  private businessDay?: string;
  private inFlight?: {
    lifecycle: Promise<{ leasesReady: boolean; masterLeasesReady: boolean }>;
    done: Promise<void>;
  };
  private shuttingDown = false;

  constructor(
    private readonly leases: LeaseLifecycleService,
    private readonly masterLeases: ExpireMasterLeasesService,
    private readonly bills: BillingEngineService,
    private readonly expenses: ExpenseEngineService,
    private readonly continuation: LeaseContinuationService,
  ) {}

  /** 启动时先等到期状态补齐，出账可在后台继续。 */
  async onApplicationBootstrap(): Promise<void> {
    void this.run();
    await this.inFlight?.lifecycle;
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.shuttingDown = true;
    await this.inFlight?.done;
  }

  /** 上海零点切换业务日，后续触发仅补跑当天尚未完成的阶段。 */
  @Cron('*/5 * * * *', { timeZone: 'Asia/Shanghai' })
  run(today = businessDateStart()): Promise<void> {
    if (this.shuttingDown) return Promise.resolve();
    if (this.inFlight) return this.inFlight.done;

    const day = dateKeyOf(today);
    if (day !== this.businessDay) {
      this.businessDay = day;
      this.completed.clear();
    }
    const lifecycle = this.prepareContracts(today, day);
    const done = lifecycle
      .then((ready) => this.generateBills(today, day, ready))
      .finally(() => {
        this.inFlight = undefined;
      });
    this.inFlight = { lifecycle, done };
    return done;
  }

  /** 完成两类合同的到期处理，记录各自是否允许继续出账。 */
  private async prepareContracts(today: Date, day: string) {
    const leasesReady = await this.runStage(
      day,
      '租约交接与到期流转',
      async () => {
        await this.leases.completeDueHandovers(today);
        await this.continuation.autoRenewExpiredLeases(today);
        await this.leases.expireLeases(today);
      },
    );
    const masterLeasesReady = await this.runStage(day, '拿房合同到期流转', () =>
      this.masterLeases.expireMasterLeases(today),
    );
    return { leasesReady, masterLeasesReady };
  }

  /** 只有到期处理完成的一侧才能出账，两侧可以独立补跑。 */
  private async generateBills(
    today: Date,
    day: string,
    {
      leasesReady,
      masterLeasesReady,
    }: { leasesReady: boolean; masterLeasesReady: boolean },
  ): Promise<void> {
    if (leasesReady)
      await this.runStage(day, '应收出账', () =>
        this.bills.generateCurrentBills(today),
      );
    if (masterLeasesReady)
      await this.runStage(day, '应付出账', () =>
        this.expenses.generateExpenses(today),
      );
  }

  /** 仅成功的阶段记为完成，处理失败后等待下一次触发。 */
  private async runStage(
    day: string,
    stage: string,
    execute: () => Promise<unknown>,
  ): Promise<boolean> {
    if (this.completed.has(stage)) return true;
    try {
      await execute();
      this.completed.add(stage);
      this.logger.log(`${day} ${stage}完成`);
      return true;
    } catch (error) {
      this.logger.error(`${day} ${stage}失败`, error);
      return false;
    }
  }
}
