import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { CheckoutService } from '../../checkouts';
import { Checkout } from '../../checkouts/entities/checkout.entity';
import { Settlement } from '../../checkouts/entities/settlement.entity';
import { LeaseQueryService } from '../../leases';
import {
  MasterLeaseTerminationTask,
  MasterLeaseTerminationTaskStatus,
} from '../entities/master-lease-termination-task.entity';
import { MasterLeaseTerminationTaskStep } from '../entities/master-lease-termination-task-step.entity';
import { MasterLeasesService } from './master-leases.service';
import { MasterLeaseTerminationTaskRunner } from './master-lease-termination-task.runner';
import { TerminateMasterLeaseService } from './terminate-master-lease.service';

type RepoMock = {
  findOne: jest.Mock;
  findOneBy: jest.Mock;
  find: jest.Mock;
  update: jest.Mock;
  count: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  findOne: jest.fn(),
  findOneBy: jest.fn(),
  find: jest.fn().mockResolvedValue([]),
  update: jest.fn().mockResolvedValue({ affected: 1 }),
  count: jest.fn(),
});

describe('MasterLeaseTerminationTaskRunner', () => {
  let runner: MasterLeaseTerminationTaskRunner;
  let taskRepo: RepoMock;
  let stepRepo: RepoMock;
  let checkoutRepo: RepoMock;
  let settlementRepo: RepoMock;
  let masterLeasesService: { getById: jest.Mock };
  let leaseQueries: {
    findEffectiveByApartment: jest.Mock;
    findById: jest.Mock;
  };
  let checkoutService: { terminateLease: jest.Mock };
  let terminateMasterLeaseService: { execute: jest.Mock };

  beforeEach(async () => {
    taskRepo = createRepoMock();
    stepRepo = createRepoMock();
    checkoutRepo = createRepoMock();
    settlementRepo = createRepoMock();
    masterLeasesService = {
      getById: jest.fn().mockResolvedValue({ id: 'ml1', apartmentId: 'a1' }),
    };
    leaseQueries = {
      findEffectiveByApartment: jest.fn().mockResolvedValue([]),
      findById: jest.fn(),
    };
    checkoutService = { terminateLease: jest.fn() };
    terminateMasterLeaseService = { execute: jest.fn() };
    const manager = {
      getRepository: jest.fn(() => stepRepo),
    } as unknown as EntityManager;
    const dataSource = {
      transaction: jest.fn((cb: (m: EntityManager) => unknown) => cb(manager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MasterLeaseTerminationTaskRunner,
        { provide: DataSource, useValue: dataSource },
        { provide: MasterLeasesService, useValue: masterLeasesService },
        { provide: LeaseQueryService, useValue: leaseQueries },
        { provide: CheckoutService, useValue: checkoutService },
        {
          provide: TerminateMasterLeaseService,
          useValue: terminateMasterLeaseService,
        },
        {
          provide: getRepositoryToken(MasterLeaseTerminationTask),
          useValue: taskRepo,
        },
        {
          provide: getRepositoryToken(MasterLeaseTerminationTaskStep),
          useValue: stepRepo,
        },
        { provide: getRepositoryToken(Checkout), useValue: checkoutRepo },
        { provide: getRepositoryToken(Settlement), useValue: settlementRepo },
      ],
    }).compile();
    runner = module.get(MasterLeaseTerminationTaskRunner);
  });

  it('应用启动：中断的 RUNNING 任务恢复为 PENDING 并继续执行', async () => {
    taskRepo.find.mockResolvedValue([{ id: 'task1' }]);
    const kick = jest.spyOn(runner, 'kick').mockImplementation(() => {});

    await runner.onApplicationBootstrap();

    expect(taskRepo.update).toHaveBeenCalledWith(
      { status: MasterLeaseTerminationTaskStatus.RUNNING },
      {
        status: MasterLeaseTerminationTaskStatus.PENDING,
        currentStep: 'RECOVERING',
      },
    );
    expect(taskRepo.find).toHaveBeenCalledWith({
      where: { status: MasterLeaseTerminationTaskStatus.PENDING },
      select: { id: true },
    });
    expect(kick).toHaveBeenCalledWith('task1');
  });

  it('run：原子领取 PENDING 任务后进入 RUNNING 并执行', async () => {
    const task = {
      id: 'task1',
      masterLeaseId: 'ml1',
      status: MasterLeaseTerminationTaskStatus.PENDING,
    };
    taskRepo.findOneBy.mockResolvedValue(task);
    const execute = jest
      .spyOn(runner as unknown as { execute: () => Promise<void> }, 'execute')
      .mockResolvedValue(undefined);

    await runner.run(task.id);

    expect(taskRepo.update).toHaveBeenCalledWith(
      { id: 'task1', status: MasterLeaseTerminationTaskStatus.PENDING },
      expect.objectContaining({
        status: MasterLeaseTerminationTaskStatus.RUNNING,
        startedAt: expect.any(Date),
        currentStep: 'PREPARING',
      }),
    );
    expect(execute).toHaveBeenCalledWith(task);
  });

  it('run：任务已被其他执行器领取时直接返回', async () => {
    taskRepo.findOneBy.mockResolvedValue({
      id: 'task1',
      status: MasterLeaseTerminationTaskStatus.RUNNING,
    });
    const execute = jest
      .spyOn(runner as unknown as { execute: () => Promise<void> }, 'execute')
      .mockResolvedValue(undefined);

    await runner.run('task1');

    expect(taskRepo.update).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('run：执行异常时任务标记 FAILED，保留步骤结果供重试', async () => {
    taskRepo.findOneBy.mockResolvedValue({
      id: 'task1',
      masterLeaseId: 'ml1',
      status: MasterLeaseTerminationTaskStatus.PENDING,
    });
    jest
      .spyOn(runner as unknown as { execute: () => Promise<void> }, 'execute')
      .mockRejectedValue(new Error('后续租约失败'));

    await runner.run('task1');

    expect(stepRepo.update).toHaveBeenCalledWith(
      {
        taskId: 'task1',
        status: expect.anything(),
      },
      expect.objectContaining({
        status: 'FAILED',
        error: '后续租约失败',
      }),
    );
    expect(taskRepo.update).toHaveBeenCalledWith(
      'task1',
      expect.objectContaining({
        status: MasterLeaseTerminationTaskStatus.FAILED,
        error: '后续租约失败',
        completedAt: expect.any(Date),
      }),
    );
  });

  it('关闭时等待已领取任务完成', async () => {
    let finishRun: (() => void) | undefined;
    const run = jest.spyOn(runner, 'run').mockReturnValue(
      new Promise<void>((resolve) => {
        finishRun = resolve;
      }),
    );
    runner.kick('task1');
    await new Promise<void>((resolve) => setImmediate(resolve));

    let closed = false;
    const shutdown = runner.onApplicationShutdown().then(() => {
      closed = true;
    });
    await Promise.resolve();

    expect(closed).toBe(false);
    finishRun?.();
    await shutdown;
    expect(run).toHaveBeenCalledWith('task1');
  });

  it('关闭后不领取新任务', async () => {
    const run = jest.spyOn(runner, 'run').mockResolvedValue(undefined);

    await runner.onApplicationShutdown();
    runner.kick('task1');
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(run).not.toHaveBeenCalled();
  });
});
