import { TerminationProgress, MasterLeasesService } from '../../master-leases';
import { LeaseCheckoutPlansService, LeaseQueryService } from '../../leases';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager, Not } from 'typeorm';
import { LeaseCheckoutService } from '../../checkouts';
import { Checkout } from '../../inspections/entities/checkout.entity';
import {
  Settlement,
  SettlementStatus,
} from '../../checkouts/entities/settlement.entity';
import {
  MasterLeaseTerminationTask,
  MasterLeaseTerminationTaskStatus,
} from '../../master-leases/entities/master-lease-termination-task.entity';
import {
  MasterLeaseTerminationStepStatus,
  MasterLeaseTerminationStepType,
  MasterLeaseTerminationTaskStep,
} from '../../master-leases/entities/master-lease-termination-task-step.entity';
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
    findOccupyingByApartment: jest.Mock;
    findById: jest.Mock;
  };
  let leaseCheckout: { terminateLease: jest.Mock };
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
      findOccupyingByApartment: jest.fn().mockResolvedValue([]),
      findById: jest.fn(),
    };
    leaseCheckout = { terminateLease: jest.fn() };
    terminateMasterLeaseService = { execute: jest.fn() };
    const manager = {
      getRepository: jest.fn(() => stepRepo),
    } as unknown as EntityManager;
    const dataSource = {
      transaction: jest.fn((cb: (m: EntityManager) => unknown) => cb(manager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TerminationProgress,
        MasterLeaseTerminationTaskRunner,
        { provide: DataSource, useValue: dataSource },
        { provide: MasterLeasesService, useValue: masterLeasesService },
        { provide: LeaseQueryService, useValue: leaseQueries },
        {
          provide: LeaseCheckoutPlansService,
          useValue: { scheduleCheckout: jest.fn() },
        },
        { provide: LeaseCheckoutService, useValue: leaseCheckout },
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
      { id: 'task1', status: MasterLeaseTerminationTaskStatus.RUNNING },
      expect.objectContaining({
        status: MasterLeaseTerminationTaskStatus.FAILED,
        error: '后续租约失败',
        completedAt: expect.any(Date),
      }),
    );
  });

  it('最终步骤已成功但主任务未收尾时，恢复后仍完成主任务', async () => {
    taskRepo.findOneBy.mockResolvedValue({
      id: 'task1',
      masterLeaseId: 'ml1',
      status: MasterLeaseTerminationTaskStatus.PENDING,
      request: {},
      operatorId: 'u1',
      checkoutId: null,
      settlementId: null,
    });
    stepRepo.find.mockResolvedValue([
      {
        id: 'step-master',
        taskId: 'task1',
        stepKey: 'master-lease',
        stepType: MasterLeaseTerminationStepType.MASTER_LEASE,
        status: MasterLeaseTerminationStepStatus.SUCCEEDED,
        checkoutId: 'checkout-1',
      },
    ]);
    settlementRepo.findOne.mockResolvedValue({ id: 'settlement-1' });

    await runner.run('task1');

    expect(settlementRepo.findOne).toHaveBeenCalledWith({
      where: { checkoutId: 'checkout-1', status: Not(SettlementStatus.VOID) },
    });
    expect(terminateMasterLeaseService.execute).not.toHaveBeenCalled();
    expect(taskRepo.update).toHaveBeenCalledWith(
      { id: 'task1', status: MasterLeaseTerminationTaskStatus.RUNNING },
      expect.objectContaining({
        status: MasterLeaseTerminationTaskStatus.SUCCEEDED,
        currentStep: 'DONE',
        checkoutId: 'checkout-1',
        settlementId: 'settlement-1',
      }),
    );
  });

  it('提前终止的租约步骤在恢复时复用原验收单，不重复退租', async () => {
    taskRepo.findOneBy.mockResolvedValue({
      id: 'task1',
      masterLeaseId: 'ml1',
      status: MasterLeaseTerminationTaskStatus.PENDING,
      request: {},
      operatorId: 'u1',
    });
    stepRepo.find.mockResolvedValue([
      {
        id: 'step-lease',
        taskId: 'task1',
        stepKey: 'lease:l1',
        stepType: MasterLeaseTerminationStepType.LEASE,
        leaseId: 'l1',
        status: MasterLeaseTerminationStepStatus.RUNNING,
      },
      {
        id: 'step-master',
        taskId: 'task1',
        stepKey: 'master-lease',
        stepType: MasterLeaseTerminationStepType.MASTER_LEASE,
        status: MasterLeaseTerminationStepStatus.SUCCEEDED,
        checkoutId: 'checkout-master',
      },
    ]);
    leaseQueries.findById.mockResolvedValue({
      id: 'l1',
      status: 'TERMINATED',
    });
    checkoutRepo.findOne.mockResolvedValue({ id: 'checkout-lease' });
    settlementRepo.findOne.mockResolvedValue(null);

    await runner.run('task1');

    expect(leaseCheckout.terminateLease).not.toHaveBeenCalled();
    expect(stepRepo.update).toHaveBeenCalledWith(
      'step-lease',
      expect.objectContaining({
        status: MasterLeaseTerminationStepStatus.SUCCEEDED,
        checkoutId: 'checkout-lease',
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
