import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { LeaseQueryService } from '../../leases';
import { Lease } from '../../leases/entities/lease.entity';
import { MasterLease } from '../entities/master-lease.entity';
import {
  MasterLeaseTerminationTask,
  MasterLeaseTerminationTaskStatus,
} from '../entities/master-lease-termination-task.entity';
import {
  MasterLeaseTerminationTaskStep,
  MasterLeaseTerminationStepStatus,
  MasterLeaseTerminationStepType,
} from '../entities/master-lease-termination-task-step.entity';
export const WAITING_FOR_SETTLEMENT = 'WAITING_FOR_SETTLEMENT';
@Injectable()
export class TerminationProgress {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leaseQueries: LeaseQueryService,
    @InjectRepository(MasterLeaseTerminationTask)
    private readonly tasks: Repository<MasterLeaseTerminationTask>,
    @InjectRepository(MasterLeaseTerminationTaskStep)
    private readonly steps: Repository<MasterLeaseTerminationTaskStep>,
  ) {}
  /** 重启时把中断的执行恢复为可领取状态。 */
  async recoverInterrupted() {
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
    return pending;
  }
  /** 原有退换房计划均已关闭时，原子唤醒等待中的清退任务。 */
  async resumeReady() {
    const readySteps = this.steps
      .createQueryBuilder('step')
      .select('step.taskId')
      .innerJoin(Lease, 'lease', 'lease.id = step.leaseId')
      .where('step.status = :stepStatus', {
        stepStatus: MasterLeaseTerminationStepStatus.RUNNING,
      })
      .andWhere(
        'NOT EXISTS (SELECT FROM lease_transfer_plans t WHERE t."leaseId"=lease.id) AND NOT EXISTS (SELECT FROM lease_checkout_plans p WHERE p."leaseId"=lease.id)',
      );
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
    return resumed;
  }
  /** 只允许一个执行器领取待处理任务。 */
  async claim(taskId: string) {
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

    return task;
  }
  startStep(id: string) {
    return this.steps.update(id, {
      status: MasterLeaseTerminationStepStatus.RUNNING,
      startedAt: new Date(),
      error: null,
    });
  }
  finishStep(id: string, checkoutId: string | null) {
    return this.steps.update(id, {
      status: MasterLeaseTerminationStepStatus.SUCCEEDED,
      checkoutId,
      completedAt: new Date(),
      error: null,
    });
  }
  failStep(id: string, error: string) {
    return this.steps.update(id, {
      status: MasterLeaseTerminationStepStatus.FAILED,
      error,
      completedAt: new Date(),
    });
  }
  skipStep(id: string) {
    return this.steps.update(id, {
      status: MasterLeaseTerminationStepStatus.SKIPPED,
      completedAt: new Date(),
    });
  }
  /** 首次执行时保存当时需清退的租约列表 + 拿房终止步骤；重试复用既有步骤 */
  async prepareSteps(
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
          leaseId: lease.id,
          roomNo: lease.room?.roomNo ?? null,
          status: MasterLeaseTerminationStepStatus.PENDING,
        }),
      );
      rows.push(
        repo.create({
          taskId: task.id,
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

  /** 仅执行中的任务可以完成；已被其他执行器完成时保持幂等。 */
  async markTaskSucceeded(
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

  async updateCurrentStep(taskId: string, currentStep: string): Promise<void> {
    await this.tasks.update(taskId, { currentStep });
  }

  /** 保留未完成步骤的失败原因供重试。 */
  async fail(taskId: string, message: string) {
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
  }
}
