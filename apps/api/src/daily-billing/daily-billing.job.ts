import { DataSource } from 'typeorm';
import {
  businessContext,
  runningApartments,
  systemContext,
} from '../shared/database/business-context';
import { runApartmentStage } from './apartment-stages';
import { diagnostic } from '../common/utils/diagnostic';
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
  private readonly retryTargets = new Map<string, Set<string>>();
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
    private readonly db?: DataSource,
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

    if (process.env.APARTMENT_MODE === 'true') {
      const done = this.runApartments(today)
        .catch((error) => this.logger.error(diagnostic(error)))
        .finally(() => {
          this.inFlight = undefined;
        });
      this.inFlight = {
        lifecycle: done.then(() => ({
          leasesReady: true,
          masterLeasesReady: true,
        })),
        done,
      };
      return done;
    }
    const day = dateKeyOf(today);
    if (day !== this.businessDay) {
      this.businessDay = day;
      this.completed.clear();
      this.retryTargets.clear();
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

  /** 单寓失败不阻塞其他公寓。按业务日重试断点，停用期间的历史补跑需单独确认。 */
  private async runApartments(today: Date) {
    const db = this.db!;
    for (const { apartmentId, accessVersion } of await runningApartments(
      db.manager,
    )) {
      if (this.shuttingDown) break;
      try {
        await businessContext.run(
          systemContext(apartmentId, accessVersion),
          async () => {
            const days = await db.query<{ day: string }[]>(
              `WITH candidates AS (
            SELECT generate_series("billingStart"::timestamp,$2::date::timestamp,interval '1 day')::date AS day
            FROM apartment_access WHERE "apartmentId"=$1)
            SELECT c.day::text FROM candidates c WHERE c.day<=$2 AND (SELECT count(*) FROM apartment_jobs j WHERE j."apartmentId"=$1 AND j.day=c.day AND j.stage IN ('租约交接与到期流转','拿房合同到期流转','应收出账','应付出账') AND j."finishedAt" IS NOT NULL)<4
            AND NOT EXISTS(SELECT FROM apartment_service_breaks b WHERE b."apartmentId"=$1 AND b."confirmedAt" IS NULL AND c.day >= (b."suspendedAt" AT TIME ZONE 'Asia/Shanghai')::date)
            ORDER BY c.day LIMIT 31`,
              [apartmentId, dateKeyOf(today)],
            );
            for (const { day } of days) {
              const date = new Date(day + 'T00:00:00Z');
              const ready = await this.prepareContracts(date, day);
              await this.generateBills(date, day, ready);
              // 后一天的出账会补齐前序账期，未完成或被另一实例领取时不能越过断点。
              if (!ready.leasesReady || !ready.masterLeasesReady) break;
              const [complete] = await db.query<unknown[]>(
                `SELECT 1 FROM apartment_jobs WHERE "apartmentId"=$1 AND day=$2 AND stage IN ('应收出账','应付出账') AND "finishedAt" IS NOT NULL HAVING count(*)=2`,
                [apartmentId, day],
              );
              if (!complete) break;
            }
          },
        );
      } catch (error) {
        this.logger.error(apartmentId + ' ' + diagnostic(error));
      }
    }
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
      await this.runBilling(day, '应收出账', (ids) =>
        this.bills.generateCurrentBills(today, ids),
      );
    if (masterLeasesReady)
      await this.runBilling(day, '应付出账', (ids) =>
        this.expenses.generateExpenses(today, ids),
      );
  }

  /** 单个合同出错仍继续本批其他合同。下一轮只重试失败项，跨日和重启后全量幂等补账。 */
  private async runBilling(
    day: string,
    stage: string,
    generate: (ids?: ReadonlySet<string>) => Promise<{ failedIds: string[] }>,
  ) {
    if (businessContext.getStore()) {
      await runApartmentStage(
        this.db!,
        day,
        stage,
        async (ids) => (await generate(ids)).failedIds,
      );
      return;
    }
    await this.runStage(day, stage, async () => {
      const { failedIds } = await generate(this.retryTargets.get(stage));
      if (failedIds.length) {
        this.retryTargets.set(stage, new Set(failedIds));
        throw new AggregateError([], '部分合同出账失败');
      }
      this.retryTargets.delete(stage);
    });
  }

  /** 仅成功的阶段记为完成，处理失败后等待下一次触发。 */
  private async runStage(
    day: string,
    stage: string,
    execute: () => Promise<unknown>,
  ): Promise<boolean> {
    if (businessContext.getStore())
      return runApartmentStage(this.db!, day, stage, async () => {
        await execute();
      });
    if (this.completed.has(stage)) return true;
    const start = Date.now();
    try {
      await execute();
      this.completed.add(stage);
      this.logger.log(`${day} ${stage}完成 durationMs=${Date.now() - start}`);
      return true;
    } catch (error) {
      this.logger.error(
        `${day} ${stage}失败 durationMs=${Date.now() - start} reason=${diagnostic(error)}`,
      );
      return false;
    }
  }
}
