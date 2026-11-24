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
import { DataSource, Repository } from 'typeorm';
import { CheckoutService, TerminationReason } from '../../checkouts';
import {
  Checkout,
  CheckoutStatus,
} from '../../checkouts/entities/checkout.entity';
import { Settlement } from '../../checkouts/entities/settlement.entity';
import { LeaseQueryService } from '../../leases';
import { LeaseStatus } from '../../leases/entities/lease.entity';
import { ForceTerminateMasterLeaseDto } from '../dto/force-terminate-master-lease.dto';
import {
  MasterLeaseTerminationStepStatus,
  MasterLeaseTerminationStepType,
  MasterLeaseTerminationTaskStep,
} from '../entities/master-lease-termination-task-step.entity';
import {
  MasterLeaseTerminationTask,
  MasterLeaseTerminationTaskStatus,
} from '../entities/master-lease-termination-task.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../entities/master-lease.entity';
import { MasterLeasesService } from './master-leases.service';
import { TerminateMasterLeaseService } from './terminate-master-lease.service';

const SETTLEMENT_POLL_INTERVAL_MS = 5000;
const WAITING_FOR_SETTLEMENT = 'WAITING_FOR_SETTLEMENT';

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
    private readonly dataSource: DataSource,
    private readonly masterLeasesService: MasterLeasesService,
    private readonly leaseQueries: LeaseQueryService,
    private readonly checkoutService: CheckoutService,
    private readonly terminateMasterLeaseService: TerminateMasterLeaseService,
    @InjectRepository(MasterLeaseTerminationTask)
    private readonly tasks: Repository<MasterLeaseTerminationTask>,
    @InjectRepository(MasterLeaseTerminationTaskStep)
    private readonly steps: Repository<MasterLeaseTerminationTaskStep>,
    @InjectRepository(Checkout)
    private readonly checkouts: Repository<Checkout>,
    @InjectRepository(Settlement)
    private readonly settlements: Repository<Settlement>,
  ) {}

  /** 应用重启恢复：中断的 RUNNING 任务回到 PENDING 后继续执行 */
  async onApplicationBootstrap(): Promise<void> {
    await this.tasks.update(
      { status: MasterLeaseTerminationTaskStatus.RUNNING },
      {
        status: MasterLeaseTerminationTaskStatus.PENDING,
        currentStep: 'RECOVERING',
      },
    );
    const pending = await this.tasks.find({
      where: { status: MasterLeaseTerminationTaskStatus.PENDING },
      select: { id: true },
    });
    for (const task of pending) this.kick(task.id);
  }

  /** 只领取关联验收单已结算或已作废的等待任务。条件更新保证并发唤醒只成功一次。 */
  @Interval(SETTLEMENT_POLL_INTERVAL_MS)
  async resumeSettledTasks(): Promise<void> {
    if (this.shuttingDown) return;
    const readySteps = this.steps
      .createQueryBuilder('step')
      .select('step.taskId')
      .innerJoin(Checkout, 'checkout', 'checkout.id = step.checkoutId')
      .where('step.status = :stepStatus', {
        stepStatus: MasterLeaseTerminationStepStatus.RUNNING,
      })
      .andWhere('checkout.status IN (:...closed)', {
        closed: [CheckoutStatus.SETTLED, CheckoutStatus.VOID],
      });
    const resumed = await this.tasks
      .createQueryBuilder()
      .update()
      .set({
        status: MasterLeaseTerminationTaskStatus.PENDING,
        currentStep: 'RESUMING',
      })
      .where({
        status: MasterLeaseTerminationTaskStatus.RUNNING,
        currentStep: WAITING_FOR_SETTLEMENT,
      })
      .andWhere(`id IN (${readySteps.getQuery()})`, readySteps.getParameters())
      .returning('id')
      .execute();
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
    const task = await this.tasks.findOneBy({ id: taskId });
    if (!task || task.status !== MasterLeaseTerminationTaskStatus.PENDING)
      return;
    const claimed = await this.tasks.update(
      { id: taskId, status: MasterLeaseTerminationTaskStatus.PENDING },
      {
        status: MasterLeaseTerminationTaskStatus.RUNNING,
        startedAt: new Date(),
        error: null,
        currentStep: 'PREPARING',
      },
    );
    if (!claimed.affected) return;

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
    const steps = await this.prepareSteps(task, masterLease);

    await this.updateCurrentStep(task.id, 'TERMINATING_LEASES');
    for (const step of steps.filter(
      (item) => item.stepType === MasterLeaseTerminationStepType.LEASE,
    )) {
      if (
        step.status === MasterLeaseTerminationStepStatus.SUCCEEDED ||
        step.status === MasterLeaseTerminationStepStatus.SKIPPED
      )
        continue;
      await this.steps.update(step.id, {
        status: MasterLeaseTerminationStepStatus.RUNNING,
        startedAt: new Date(),
        error: null,
      });
      try {
        const result = await this.terminateLeaseStep(step, task, dto);
        if (result.waiting) {
          await this.waitForSettlement(task.id, step.id, result.checkoutId);
          return;
        }
        await this.steps.update(step.id, {
          status: MasterLeaseTerminationStepStatus.SUCCEEDED,
          checkoutId: result.checkoutId,
          completedAt: new Date(),
          error: null,
        });
      } catch (error) {
        await this.steps.update(step.id, {
          status: MasterLeaseTerminationStepStatus.FAILED,
          error: this.errorMessage(error),
          completedAt: new Date(),
        });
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

    await this.steps.update(finalStep.id, {
      status: MasterLeaseTerminationStepStatus.RUNNING,
      startedAt: new Date(),
      error: null,
    });
    await this.updateCurrentStep(task.id, 'TERMINATING_MASTER_LEASE');
    try {
      const current = await this.masterLeasesService.getById(
        task.masterLeaseId,
      );
      let checkoutId: string | null = null;
      let settlementId: string | null = null;
      if (current.status === MasterLeaseStatus.TERMINATED) {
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
      await this.steps.update(finalStep.id, {
        status: MasterLeaseTerminationStepStatus.SUCCEEDED,
        checkoutId,
        completedAt: new Date(),
        error: null,
      });
      await this.markTaskSucceeded(task.id, checkoutId, settlementId);
    } catch (error) {
      await this.steps.update(finalStep.id, {
        status: MasterLeaseTerminationStepStatus.FAILED,
        error: this.errorMessage(error),
        completedAt: new Date(),
      });
      await this.fail(task.id, error);
    }
  }

  /** 保存待办理的验收单与任务阶段，进程重启后可按同一验收单继续。 */
  private async waitForSettlement(
    taskId: string,
    stepId: string,
    checkoutId: string,
  ) {
    await this.dataSource.transaction(async (manager) => {
      await manager.update(MasterLeaseTerminationTaskStep, stepId, {
        checkoutId,
      });
      await manager.update(MasterLeaseTerminationTask, taskId, {
        currentStep: WAITING_FOR_SETTLEMENT,
      });
    });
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
      lease.status === LeaseStatus.TERMINATED_EARLY
    ) {
      return {
        checkoutId: (await this.findLeaseCheckout(step.leaseId))?.id ?? null,
      };
    }
    if (lease.status === LeaseStatus.PENDING_PAYMENT) {
      throw new BadRequestException(
        '存在待首款租约，请先处理待首款租约后再重试清退',
      );
    }
    if (lease.status === LeaseStatus.TERMINATING) {
      const pending = await this.checkouts.findOneBy({
        leaseId: step.leaseId,
        status: CheckoutStatus.INSPECTED,
      });
      if (pending) return { waiting: true as const, checkoutId: pending.id };
      throw new BadRequestException('退租中的租约缺少待结算验收单');
    }
    if (
      lease.status !== LeaseStatus.ACTIVE &&
      lease.status !== LeaseStatus.RENEWING &&
      lease.status !== LeaseStatus.EXPIRED
    ) {
      await this.steps.update(step.id, {
        status: MasterLeaseTerminationStepStatus.SKIPPED,
        completedAt: new Date(),
      });
      return { checkoutId: null };
    }
    const input = {
      inspectionNote: dto.inspectionNote ?? '强制清退',
      damageDeduction: 0,
      terminationReason: TerminationReason.MUTUAL,
    };
    try {
      const result = await this.checkoutService.terminateLease(
        step.leaseId,
        input,
        task.operatorId,
      );
      return { checkoutId: result.checkoutId };
    } catch (error) {
      if (!(error instanceof ManualSettlementRequiredException)) throw error;
      // 一次性结算事务已回滚，另起事务生成供经办人办理的验收单。
      const checkout = await this.checkoutService.terminateLease(
        step.leaseId,
        { ...input, initiateOnly: true },
        task.operatorId,
      );
      return { waiting: true as const, checkoutId: checkout.checkoutId };
    }
  }

  /** 首次执行时保存当时需清退的租约列表 + 拿房终止步骤；重试复用既有步骤 */
  private async prepareSteps(
    task: MasterLeaseTerminationTask,
    masterLease: MasterLease,
  ): Promise<MasterLeaseTerminationTaskStep[]> {
    const existing = await this.steps.find({ where: { taskId: task.id } });
    if (existing.length > 0) return this.sortSteps(existing);

    const leases = await this.leaseQueries.findOccupyingByApartment(
      masterLease.apartmentId,
    );
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(MasterLeaseTerminationTaskStep);
      const rows = leases.map((lease) =>
        repo.create({
          taskId: task.id,
          stepKey: `lease:${lease.id}`,
          stepType: MasterLeaseTerminationStepType.LEASE,
          leaseId: lease.id,
          roomNo: lease.room?.roomNo ?? null,
          status: MasterLeaseTerminationStepStatus.PENDING,
        }),
      );
      rows.push(
        repo.create({
          taskId: task.id,
          stepKey: 'master-lease',
          stepType: MasterLeaseTerminationStepType.MASTER_LEASE,
          status: MasterLeaseTerminationStepStatus.PENDING,
        }),
      );
      await repo.save(rows);
    });
    return this.findSteps(task.id);
  }

  private sortSteps(
    steps: MasterLeaseTerminationTaskStep[],
  ): MasterLeaseTerminationTaskStep[] {
    return [...steps].sort((a, b) => {
      if (a.stepType !== b.stepType)
        return a.stepType === MasterLeaseTerminationStepType.LEASE ? -1 : 1;
      // 逐租约步骤按房间号稳定排序，保证进度与重试顺序可预期
      const left = a.roomNo ?? a.stepKey;
      const right = b.roomNo ?? b.stepKey;
      return left.localeCompare(right, 'zh-CN', { numeric: true });
    });
  }

  private findSteps(taskId: string): Promise<MasterLeaseTerminationTaskStep[]> {
    return this.steps
      .find({ where: { taskId } })
      .then((steps) => this.sortSteps(steps));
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
      where: { checkoutId },
      order: { createdAt: 'DESC' },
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
    await this.markTaskSucceeded(task.id, checkoutId, settlementId);
  }

  /** 仅执行中的任务可以完成；已被其他执行器完成时保持幂等。 */
  private async markTaskSucceeded(
    taskId: string,
    checkoutId: string | null,
    settlementId: string | null,
  ): Promise<void> {
    const updated = await this.tasks.update(
      { id: taskId, status: MasterLeaseTerminationTaskStatus.RUNNING },
      {
        status: MasterLeaseTerminationTaskStatus.SUCCEEDED,
        currentStep: 'DONE',
        checkoutId,
        settlementId,
        completedAt: new Date(),
        error: null,
      },
    );
    if (updated.affected) return;
    const current = await this.tasks.findOneBy({ id: taskId });
    if (current?.status !== MasterLeaseTerminationTaskStatus.SUCCEEDED) {
      throw new Error('清退任务当前状态不允许完成');
    }
  }

  private async updateCurrentStep(
    taskId: string,
    currentStep: string,
  ): Promise<void> {
    await this.tasks.update(taskId, { currentStep });
  }

  private async fail(taskId: string, error: unknown): Promise<void> {
    const message = this.errorMessage(error);
    await this.steps.update(
      { taskId, status: MasterLeaseTerminationStepStatus.RUNNING },
      {
        status: MasterLeaseTerminationStepStatus.FAILED,
        error: message,
        completedAt: new Date(),
      },
    );
    await this.tasks.update(
      { id: taskId, status: MasterLeaseTerminationTaskStatus.RUNNING },
      {
        status: MasterLeaseTerminationTaskStatus.FAILED,
        error: message,
        completedAt: new Date(),
      },
    );
    this.logger.warn(`清退任务 ${taskId} 失败：${message}`);
  }

  private errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return String(error);
  }
}
