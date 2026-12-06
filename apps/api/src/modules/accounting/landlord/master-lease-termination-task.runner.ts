import {
  TerminationProgress,
  WAITING_FOR_SETTLEMENT,
  ForceTerminateMasterLeaseDto,
  MasterLeasesService,
} from '../../master-leases';
import { LeaseCheckoutPlansService, LeaseQueryService } from '../../leases';
import { ManualSettlementRequiredException } from '../../../shared/manual-settlement-required.exception';
import { Interval } from '@nestjs/schedule';
import {
  BadRequestException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { LeaseCheckoutService, TerminationReason } from '../../checkouts';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import { Checkout } from '../../inspections/entities/checkout.entity';
import {
  Settlement,
  SettlementStatus,
} from '../../checkouts/entities/settlement.entity';
import {
  LegacyLeaseStage,
  LeaseStatus,
} from '../../leases/entities/lease.entity';
import {
  MasterLeaseTerminationStepStatus,
  MasterLeaseTerminationStepType,
  MasterLeaseTerminationTaskStep,
} from '../../master-leases/entities/master-lease-termination-task-step.entity';
import { MasterLeaseTerminationTask } from '../../master-leases/entities/master-lease-termination-task.entity';
import { MasterLeaseStatus } from '../../master-leases/entities/master-lease.entity';
import { TerminateMasterLeaseService } from './terminate-master-lease.service';

const SETTLEMENT_POLL_INTERVAL_MS = 5000;

/**
 * 强制清退任务执行器：领取 PENDING 任务，逐租约退租，再执行普通拿房终止。
 * - 步骤以稳定 stepKey 记录，成功步骤在重试时跳过；
 * - 应用启动时把中断的 RUNNING 任务恢复为 PENDING 继续执行；
 * - 关闭时停止领取新任务，并等待在途任务完成；
 * - 失败保留合同操作锁定，任务标记 FAILED 供重试。
 */
@Injectable()
export class MasterLeaseTerminationTaskRunner
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(MasterLeaseTerminationTaskRunner.name);
  private readonly inFlight = new Set<Promise<void>>();
  private shuttingDown = false;

  constructor(
    private readonly masterLeasesService: MasterLeasesService,
    private readonly leaseQueries: LeaseQueryService,
    private readonly plans: LeaseCheckoutPlansService,
    private readonly leaseCheckout: LeaseCheckoutService,
    private readonly terminateMasterLeaseService: TerminateMasterLeaseService,
    private readonly progress: TerminationProgress,
    @InjectRepository(Checkout)
    private readonly checkouts: Repository<Checkout>,
    @InjectRepository(Settlement)
    private readonly settlements: Repository<Settlement>,
  ) {}

  /** 应用重启恢复：中断的 RUNNING 任务回到 PENDING 后继续执行 */
  async onApplicationBootstrap(): Promise<void> {
    const pending = await this.progress.recoverInterrupted();
    for (const task of pending) this.kick(task.id);
  }

  /** 退租计划已结算或取消后恢复任务，条件更新保证并发唤醒只领取一次。 */
  @Interval(SETTLEMENT_POLL_INTERVAL_MS)
  async resumeSettledTasks(): Promise<void> {
    if (this.shuttingDown) return;
    const resumed = await this.progress.resumeReady();
    for (const task of resumed.raw as { id: string }[]) this.kick(task.id);
  }

  /** 异步触发执行并登记在途任务，不阻塞受理请求 */
  kick(taskId: string): void {
    if (this.shuttingDown) {
      this.logger.warn(`应用正在关闭，跳过清退任务 ${taskId} 的新执行`);
      return;
    }
    const execution = new Promise<void>((resolve) => {
      setImmediate(() => {
        if (this.shuttingDown) {
          resolve();
          return;
        }
        void this.run(taskId)
          .catch((error: unknown) => {
            this.logger.error(
              `清退任务 ${taskId} 执行异常：${this.errorMessage(error)}`,
              error instanceof Error ? error.stack : undefined,
            );
          })
          .finally(resolve);
      });
    });
    this.inFlight.add(execution);
    void execution.finally(() => this.inFlight.delete(execution));
  }

  async onApplicationShutdown(): Promise<void> {
    this.shuttingDown = true;
    if (this.inFlight.size > 0) {
      this.logger.log(`等待 ${this.inFlight.size} 个清退任务执行完毕`);
      await Promise.allSettled(this.inFlight);
    }
  }

  async run(taskId: string): Promise<void> {
    const task = await this.progress.claim(taskId);
    if (!task) return;

    try {
      await this.execute(task);
    } catch (error) {
      await this.fail(taskId, error);
    }
  }

  private async execute(task: MasterLeaseTerminationTask): Promise<void> {
    const masterLease = await this.masterLeasesService.getById(
      task.masterLeaseId,
    );
    const dto = task.request as unknown as ForceTerminateMasterLeaseDto;
    const steps = await this.progress.prepareSteps(task, masterLease);

    await this.progress.updateCurrentStep(task.id, 'TERMINATING_LEASES');
    for (const step of steps.filter(
      (item) => item.stepType === MasterLeaseTerminationStepType.LEASE,
    )) {
      if (
        step.status === MasterLeaseTerminationStepStatus.SUCCEEDED ||
        step.status === MasterLeaseTerminationStepStatus.SKIPPED
      )
        continue;
      await this.progress.startStep(step.id);
      try {
        const result = await this.terminateLeaseStep(step, task, dto);
        if (result.waiting) {
          await this.waitForSettlement(task.id);
          return;
        }
        if (result.skipped) continue;
        await this.progress.finishStep(step.id, result.checkoutId);
      } catch (error) {
        await this.progress.failStep(step.id, this.errorMessage(error));
        await this.fail(task.id, error);
        return;
      }
    }

    const finalStep = steps.find(
      (item) => item.stepType === MasterLeaseTerminationStepType.MASTER_LEASE,
    );
    if (!finalStep) throw new Error('清退任务缺少拿房合同终止步骤');
    if (
      finalStep.status === MasterLeaseTerminationStepStatus.SUCCEEDED ||
      finalStep.status === MasterLeaseTerminationStepStatus.SKIPPED
    ) {
      await this.recoverSucceededTask(task, finalStep);
      return;
    }

    await this.progress.startStep(finalStep.id);
    await this.progress.updateCurrentStep(task.id, 'TERMINATING_MASTER_LEASE');
    try {
      const current = await this.masterLeasesService.getById(
        task.masterLeaseId,
      );
      let checkoutId: string | null = null;
      let settlementId: string | null = null;
      if (
        current.exitProgress === 'COMPLETED' ||
        current.status === MasterLeaseStatus.TERMINATED
      ) {
        // 合同已终止（上次执行成功但任务落库失败）：直接收尾，不重复付款/出账
        const checkout = await this.findMasterLeaseCheckout(task.masterLeaseId);
        checkoutId = checkout?.id ?? null;
        settlementId = checkout
          ? ((await this.findSettlement(checkout.id))?.id ?? null)
          : null;
      } else {
        const result = await this.terminateMasterLeaseService.execute(
          task.masterLeaseId,
          dto,
          task.operatorId,
          { allowTerminating: true },
        );
        checkoutId = result.checkout.id;
        settlementId = result.settlement.id;
      }
      await this.progress.finishStep(finalStep.id, checkoutId);
      await this.progress.markTaskSucceeded(task.id, checkoutId, settlementId);
    } catch (error) {
      await this.progress.failStep(finalStep.id, this.errorMessage(error));
      await this.fail(task.id, error);
    }
  }

  private async waitForSettlement(taskId: string) {
    await this.progress.updateCurrentStep(taskId, WAITING_FOR_SETTLEMENT);
  }

  /** 完成单个租约退租；已终止租约直接返回其验收单，不重复执行 */
  private async terminateLeaseStep(
    step: MasterLeaseTerminationTaskStep,
    task: MasterLeaseTerminationTask,
    dto: ForceTerminateMasterLeaseDto,
  ) {
    if (!step.leaseId) throw new Error('租约步骤缺少 leaseId');
    const lease = await this.leaseQueries.findById(step.leaseId);
    if (
      !lease ||
      lease.status === LeaseStatus.TERMINATED ||
      !!lease.terminatedAt
    ) {
      return {
        checkoutId: (await this.findLeaseCheckout(step.leaseId))?.id ?? null,
      };
    }
    if (lease.legacyStage === LegacyLeaseStage.PENDING_PAYMENT) {
      throw new BadRequestException(
        '存在待首款租约，请先处理待首款租约后再重试清退',
      );
    }
    if (
      lease.legacyStage === LegacyLeaseStage.PENDING_START ||
      lease.legacyStage === LegacyLeaseStage.TRANSFER_OUT ||
      lease.legacyStage === LegacyLeaseStage.TRANSFER_OUT_EARLY
    )
      throw new BadRequestException('已约定换房，请在交接完成后重试清退');
    if (lease.checkoutPlan || lease.plannedTransferDate)
      return { waiting: true as const };
    if (
      lease.status !== LeaseStatus.ACTIVE &&
      lease.status !== LeaseStatus.EXPIRED
    ) {
      await this.progress.skipStep(step.id);
      return { skipped: true as const };
    }
    const input = {
      inspectionNote: dto.inspectionNote,
      damageDeduction: 0,
      terminationReason: TerminationReason.MUTUAL,
    };
    try {
      const result = await this.leaseCheckout.terminateLease(
        step.leaseId,
        input,
        task.operatorId,
      );
      return { checkoutId: result.checkoutId };
    } catch (error) {
      if (!(error instanceof ManualSettlementRequiredException)) throw error;
      await this.plans.scheduleCheckout(step.leaseId, {
        terminateDate: startOfDay(businessDateStart()).format('YYYY-MM-DD'),
        terminationReason: input.terminationReason,
      });
      return { waiting: true as const };
    }
  }

  private findLeaseCheckout(leaseId: string): Promise<Checkout | null> {
    return this.checkouts.findOne({
      where: { leaseId },
      order: { createdAt: 'DESC' },
    });
  }

  private findMasterLeaseCheckout(
    masterLeaseId: string,
  ): Promise<Checkout | null> {
    return this.checkouts.findOne({
      where: { masterLeaseId },
      order: { createdAt: 'DESC' },
    });
  }

  private findSettlement(checkoutId: string): Promise<Settlement | null> {
    return this.settlements.findOne({
      where: { checkoutId, status: Not(SettlementStatus.VOID) },
    });
  }

  /** 最终步骤已落库但主任务未落库时，恢复验收关联并完成主任务收尾。 */
  private async recoverSucceededTask(
    task: MasterLeaseTerminationTask,
    finalStep: MasterLeaseTerminationTaskStep,
  ): Promise<void> {
    const checkoutId =
      finalStep.checkoutId ??
      task.checkoutId ??
      (await this.findMasterLeaseCheckout(task.masterLeaseId))?.id ??
      null;
    const settlementId =
      task.settlementId ??
      (checkoutId
        ? ((await this.findSettlement(checkoutId))?.id ?? null)
        : null);
    await this.progress.markTaskSucceeded(task.id, checkoutId, settlementId);
  }

  private async fail(taskId: string, error: unknown): Promise<void> {
    const message = this.errorMessage(error);
    await this.progress.fail(taskId, message);
    this.logger.warn(`清退任务 ${taskId} 失败：${message}`);
  }

  private errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return String(error);
  }
}
