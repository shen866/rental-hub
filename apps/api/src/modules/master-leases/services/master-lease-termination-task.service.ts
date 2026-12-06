import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { ForceTerminateMasterLeaseDto } from '../dto/force-terminate-master-lease.dto';
import { MasterLeaseTerminationStepDto } from '../dto/master-lease-termination-task.dto';
import { MasterLeaseTerminationTaskDto } from '../dto/master-lease-termination-task.dto';
import {
  MasterLeaseTerminationTask,
  MasterLeaseTerminationTaskStatus,
} from '../entities/master-lease-termination-task.entity';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
} from '../entities/master-lease.entity';
import { MasterLeaseLifecycleService } from './master-lease-lifecycle.service';
import { MasterLeaseTerminationTaskRunner } from './master-lease-termination-task.runner';

/**
 * 强制清退任务入口：创建任务（锁定合同以防重复操作）、查询进度、失败重试。
 * 实际清退由 MasterLeaseTerminationTaskRunner 在后台执行。
 */
@Injectable()
export class MasterLeaseTerminationTaskService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeaseLifecycle: MasterLeaseLifecycleService,
    private readonly runner: MasterLeaseTerminationTaskRunner,
    @InjectRepository(MasterLeaseTerminationTask)
    private readonly tasks: Repository<MasterLeaseTerminationTask>,
  ) {}

  /**
   * 受理强制清退：同一合同已有 PENDING/RUNNING 任务时直接返回该任务（重复点击幂等）；
   * 新任务在同一事务内保存请求快照并锁定合同。
   */
  async create(
    masterLeaseId: string,
    dto: ForceTerminateMasterLeaseDto,
    operatorId: string,
  ): Promise<MasterLeaseTerminationTask> {
    const task = await this.dataSource.transaction(async (manager) => {
      const masterLease = await manager.getRepository(MasterLease).findOne({
        where: { id: masterLeaseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!masterLease) throw new NotFoundException('拿房合同不存在');

      const active = await manager
        .getRepository(MasterLeaseTerminationTask)
        .findOne({
          where: {
            masterLeaseId,
            status: In([
              MasterLeaseTerminationTaskStatus.PENDING,
              MasterLeaseTerminationTaskStatus.RUNNING,
            ]),
          },
        });
      if (active) return active;

      if (
        !EFFECTIVE_MASTER_LEASE_STATUSES.includes(masterLease.status) ||
        masterLease.isTerminating
      ) {
        throw new BadRequestException('仅生效中的拿房合同可以强制清退');
      }
      await this.masterLeaseLifecycle.startTermination(manager, masterLeaseId);
      return manager.getRepository(MasterLeaseTerminationTask).save(
        manager.getRepository(MasterLeaseTerminationTask).create({
          masterLeaseId,
          status: MasterLeaseTerminationTaskStatus.PENDING,
          request: dto as unknown as Record<string, unknown>,
          operatorId,
        }),
      );
    });

    this.runner.kick(task.id);
    return task;
  }

  /** 任务详情（含逐租约步骤），供前端轮询 */
  async get(taskId: string): Promise<MasterLeaseTerminationTaskDto> {
    const task = await this.tasks.findOne({
      where: { id: taskId },
      relations: { steps: true },
      order: {
        steps: { roomNo: 'ASC', createdAt: 'ASC', id: 'ASC' },
      },
    });
    if (!task) throw new NotFoundException('清退任务不存在');
    return this.toDto(task);
  }

  /** 拿房合同最新一条清退任务（合同详情页恢复任务入口用） */
  async getLatestByMasterLease(
    masterLeaseId: string,
  ): Promise<MasterLeaseTerminationTaskDto | null> {
    const task = await this.tasks.findOne({
      where: { masterLeaseId },
      relations: { steps: true },
      order: {
        createdAt: 'DESC',
        steps: { roomNo: 'ASC', createdAt: 'ASC', id: 'ASC' },
      },
    });
    return task ? this.toDto(task) : null;
  }

  /** 仅 FAILED 任务可重试；条件更新保证并发请求只有一个能重新领取任务。 */
  async retry(taskId: string): Promise<MasterLeaseTerminationTaskDto> {
    const claimed = await this.tasks.update(
      { id: taskId, status: MasterLeaseTerminationTaskStatus.FAILED },
      {
        status: MasterLeaseTerminationTaskStatus.PENDING,
        error: null,
        currentStep: 'RETRY_PENDING',
        completedAt: null,
      },
    );
    if (!claimed.affected) {
      const current = await this.tasks.findOneBy({ id: taskId });
      if (!current) throw new NotFoundException('清退任务不存在');
      throw new BadRequestException('仅失败任务可以重试');
    }
    this.runner.kick(taskId);
    return this.get(taskId);
  }

  private toDto(
    task: MasterLeaseTerminationTask,
  ): MasterLeaseTerminationTaskDto {
    return {
      taskId: task.id,
      masterLeaseId: task.masterLeaseId,
      status: task.status,
      currentStep: task.currentStep ?? null,
      error: task.error ?? null,
      checkoutId: task.checkoutId ?? null,
      settlementId: task.settlementId ?? null,
      createdAt: task.createdAt,
      startedAt: task.startedAt ?? null,
      completedAt: task.completedAt ?? null,
      steps: [...(task.steps ?? [])]
        .sort((a, b) => Number(!a.leaseId) - Number(!b.leaseId))
        .map((step): MasterLeaseTerminationStepDto => ({
          stepKey: step.stepKey,
          stepType: step.stepType,
          leaseId: step.leaseId ?? null,
          roomNo: step.roomNo ?? null,
          status: step.status,
          checkoutId: step.checkoutId ?? null,
          error: step.error ?? null,
          startedAt: step.startedAt ?? null,
          completedAt: step.completedAt ?? null,
        })),
    };
  }
}
