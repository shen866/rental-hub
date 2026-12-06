import {
  TerminationTasksService,
  ForceTerminateMasterLeaseDto,
  MasterLeaseLifecycleService,
} from '../../master-leases';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import {
  MasterLeaseTerminationStepStatus,
  MasterLeaseTerminationStepType,
} from '../../master-leases/entities/master-lease-termination-task-step.entity';
import {
  MasterLeaseTerminationTask,
  MasterLeaseTerminationTaskStatus,
} from '../../master-leases/entities/master-lease-termination-task.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';
import { MasterLeaseTerminationTaskRunner } from './master-lease-termination-task.runner';
import { MasterLeaseTerminationTaskService } from './master-lease-termination-task.service';

type RepoMock = {
  findOne: jest.Mock;
  findOneBy: jest.Mock;
  find: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  findOne: jest.fn(),
  findOneBy: jest.fn(),
  find: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve({ id: 'task1', ...data })),
  update: jest.fn(),
});

describe('MasterLeaseTerminationTaskService', () => {
  let service: MasterLeaseTerminationTaskService;
  let taskRepo: RepoMock;
  let masterLeaseRepo: RepoMock;
  let manager: EntityManager;
  let lifecycle: { startTermination: jest.Mock };
  let runner: { kick: jest.Mock };

  const dto = {} as ForceTerminateMasterLeaseDto;

  beforeEach(async () => {
    taskRepo = createRepoMock();
    masterLeaseRepo = createRepoMock();
    manager = {
      getRepository: jest.fn((entity: unknown) =>
        entity === MasterLease ? masterLeaseRepo : taskRepo,
      ),
    } as unknown as EntityManager;
    const dataSource = {
      transaction: jest.fn((cb: (m: EntityManager) => unknown) => cb(manager)),
    };
    lifecycle = { startTermination: jest.fn() };
    runner = { kick: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TerminationTasksService,
        MasterLeaseTerminationTaskService,
        { provide: DataSource, useValue: dataSource },
        { provide: MasterLeaseLifecycleService, useValue: lifecycle },
        { provide: MasterLeaseTerminationTaskRunner, useValue: runner },
        {
          provide: getRepositoryToken(MasterLeaseTerminationTask),
          useValue: taskRepo,
        },
      ],
    }).compile();
    service = module.get(MasterLeaseTerminationTaskService);
  });

  it('创建任务：合同进入 TERMINATING、保存请求快照并触发执行', async () => {
    masterLeaseRepo.findOne.mockResolvedValue({
      id: 'ml1',
      status: MasterLeaseStatus.ACTIVE,
    });
    taskRepo.findOne.mockResolvedValue(null);

    const task = await service.create('ml1', dto, 'u1');

    expect(lifecycle.startTermination).toHaveBeenCalledWith(manager, 'ml1');
    expect(taskRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        masterLeaseId: 'ml1',
        status: MasterLeaseTerminationTaskStatus.PENDING,
        operatorId: 'u1',
        request: dto,
      }),
    );
    expect(task.id).toBe('task1');
    expect(runner.kick).toHaveBeenCalledWith('task1');
  });

  it('已有未完成任务时直接复用，不再创建第二个', async () => {
    masterLeaseRepo.findOne.mockResolvedValue({
      id: 'ml1',
      status: MasterLeaseStatus.ACTIVE,
    });
    const active = {
      id: 'task-existing',
      masterLeaseId: 'ml1',
      status: MasterLeaseTerminationTaskStatus.RUNNING,
    };
    taskRepo.findOne.mockResolvedValue(active);

    const task = await service.create('ml1', dto, 'u1');

    expect(task).toBe(active);
    expect(lifecycle.startTermination).not.toHaveBeenCalled();
    expect(taskRepo.save).not.toHaveBeenCalled();
    expect(runner.kick).toHaveBeenCalledWith('task-existing');
  });

  it('非生效合同拒绝创建', async () => {
    masterLeaseRepo.findOne.mockResolvedValue({
      id: 'ml1',
      status: MasterLeaseStatus.TERMINATED,
    });
    await expect(service.create('ml1', dto, 'u1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('合同不存在返回 404', async () => {
    masterLeaseRepo.findOne.mockResolvedValue(null);
    await expect(service.create('ml1', dto, 'u1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('get：返回任务与逐租约步骤', async () => {
    taskRepo.findOne.mockResolvedValue({
      id: 'task1',
      masterLeaseId: 'ml1',
      status: MasterLeaseTerminationTaskStatus.RUNNING,
      currentStep: 'TERMINATING_LEASES',
      request: {},
      operatorId: 'u1',
      error: null,
      checkoutId: null,
      settlementId: null,
      createdAt: new Date('2026-10-18T00:00:00Z'),
      startedAt: new Date('2026-10-18T00:00:01Z'),
      completedAt: null,
      steps: [
        {
          stepKey: 'lease:l1',
          stepType: MasterLeaseTerminationStepType.LEASE,
          leaseId: 'l1',
          roomNo: '101',
          status: MasterLeaseTerminationStepStatus.SUCCEEDED,
          checkoutId: 'c1',
          error: null,
          startedAt: null,
          completedAt: null,
        },
      ],
    });

    const result = await service.get('task1');

    expect(result.taskId).toBe('task1');
    expect(result.steps).toEqual([
      expect.objectContaining({
        stepKey: 'lease:l1',
        status: MasterLeaseTerminationStepStatus.SUCCEEDED,
        checkoutId: 'c1',
      }),
    ]);
  });

  it('retry：仅失败任务可重试，重试沿用原请求并重新触发执行', async () => {
    taskRepo.update.mockResolvedValue({ affected: 1 });
    const get = jest.spyOn(service, 'get').mockResolvedValue({} as never);

    await service.retry('task1');

    expect(taskRepo.update).toHaveBeenCalledWith(
      { id: 'task1', status: MasterLeaseTerminationTaskStatus.FAILED },
      {
        status: MasterLeaseTerminationTaskStatus.PENDING,
        error: null,
        currentStep: 'RETRY_PENDING',
        completedAt: null,
      },
    );
    expect(runner.kick).toHaveBeenCalledWith('task1');
    expect(get).toHaveBeenCalledWith('task1');
  });

  it('retry：并发认领失败时不重复 kick，也不覆盖其他状态', async () => {
    taskRepo.update.mockResolvedValue({ affected: 0 });
    taskRepo.findOneBy.mockResolvedValue({
      id: 'task1',
      status: MasterLeaseTerminationTaskStatus.SUCCEEDED,
    });

    await expect(service.retry('task1')).rejects.toThrow(BadRequestException);
    expect(runner.kick).not.toHaveBeenCalled();
  });
});
