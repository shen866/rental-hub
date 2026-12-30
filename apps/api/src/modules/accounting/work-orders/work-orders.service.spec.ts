import { MemberQueryService } from '../../identity';
import { PropertyQueryService } from '../../apartments';
import {
  businessContext,
  systemContext,
} from '../../../shared/database/business-context';
import { AcceptWorkOrderService } from '../../accounting';
import { DataSource } from 'typeorm';
import { User } from '../../identity/entities/user.entity';
import { SystemSettingsService } from '../../setup';
import {
  WorkOrder,
  WorkOrderStatus,
  WorkOrderType,
} from '../../work-orders/entities/work-order.entity';
import { WorkOrdersService } from '../../work-orders';
beforeEach(() => {
  jest
    .spyOn(businessContext, 'getStore')
    .mockReturnValue(systemContext('apt-1', 0));
});
afterEach(() => jest.restoreAllMocks());

describe('WorkOrdersService', () => {
  function setup(
    initialStatus = WorkOrderStatus.IN_PROGRESS,
    skipWorkOrderAcceptance = false,
  ) {
    const order = {
      id: 'wo1',
      apartmentId: 'a1',
      apartment: { id: 'a1', name: '公寓' },
      rooms: [{ id: 'r1', roomNo: '101' }],
      type: WorkOrderType.REPAIR,
      description: '维修水管',
      assigneeId: 'u1',
      assignee: '管家',
      assignments: [],
      status: initialStatus,
      affectsRental: false,
      expectedCompletionAt: new Date('2026-11-18T10:00:00Z'),
      createdById: 'u1',
    };
    const workOrderRepo = {
      findOne: jest.fn().mockResolvedValue(order),
      findOneOrFail: jest.fn().mockResolvedValue(order),
      existsBy: jest.fn().mockResolvedValue(true),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const userRepo = {
      find: jest.fn().mockResolvedValue([{ id: 'u1', username: '管家' }]),
    };
    const manager = {
      query: jest.fn().mockResolvedValue([{ username: '维修员' }]),
      getRepository: (entity: unknown) => {
        if (entity === WorkOrder) return workOrderRepo;
        if (entity === User) return userRepo;
        throw new Error('unexpected repository');
      },
    };
    const dataSource = {
      manager,
      transaction: jest.fn((callback) => callback(manager)),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === WorkOrder) return workOrderRepo;
        if (entity === User) return userRepo;
        throw new Error('unexpected repository');
      }),
    } as unknown as DataSource;
    const expenses = {
      recordWorkOrderExpense: jest.fn().mockResolvedValue('e1'),
    };
    const settings = {
      getSystemSettings: jest.fn().mockResolvedValue({
        meterReadingReminderDays: 7,
        skipWorkOrderAcceptance,
      }),
    };
    const service = new WorkOrdersService(
      dataSource,
      settings as unknown as SystemSettingsService,
      new MemberQueryService(),
      new PropertyQueryService(),
    );
    const acceptance = new AcceptWorkOrderService(
      dataSource,
      service,
      expenses as never,
    );
    return { acceptance, service, workOrderRepo, userRepo, expenses, order };
  }

  it('有费用即使设置跳过验收也只暂存金额', async () => {
    const { service, workOrderRepo, expenses } = setup(
      WorkOrderStatus.IN_PROGRESS,
      true,
    );
    await service.complete('wo1', { cost: 200 });
    expect(expenses.recordWorkOrderExpense).not.toHaveBeenCalled();
    expect(workOrderRepo.update).toHaveBeenCalledWith(
      'wo1',
      expect.objectContaining({
        status: WorkOrderStatus.PENDING_ACCEPTANCE,
      }),
    );
  });

  it('跳过验收时无支出工单直接完成', async () => {
    const { service, workOrderRepo, expenses } = setup(
      WorkOrderStatus.IN_PROGRESS,
      true,
    );
    await service.complete('wo1', { cost: 0 });
    expect(expenses.recordWorkOrderExpense).not.toHaveBeenCalled();
    expect(workOrderRepo.update).toHaveBeenCalledWith(
      'wo1',
      expect.objectContaining({
        cost: 0,
        status: WorkOrderStatus.COMPLETED,
        completedAt: expect.any(Date),
      }),
    );
  });

  it('待验收工单验收后记录验收人和完成时间', async () => {
    const { acceptance, workOrderRepo } = setup(
      WorkOrderStatus.PENDING_ACCEPTANCE,
    );
    await acceptance.accept('wo1', 'u1');
    expect(workOrderRepo.update).toHaveBeenCalledWith(
      'wo1',
      expect.objectContaining({
        status: WorkOrderStatus.COMPLETED,
        acceptedById: 'u1',
        acceptedAt: expect.any(Date),
        completedAt: expect.any(Date),
      }),
    );
  });

  it('未完成工单可流转给在职成员', async () => {
    const { service, workOrderRepo } = setup();
    await service.transfer('wo1', 'u2');
    expect(workOrderRepo.update).toHaveBeenCalledWith(
      { id: 'wo1', status: expect.anything() },
      {
        assigneeId: 'u2',
        assignee: '维修员',
        assignments: [{ at: expect.any(String), name: '维修员' }],
      },
    );
  });

  it('已完成工单不能再次执行、验收或流转', async () => {
    const { service, acceptance, workOrderRepo } = setup(
      WorkOrderStatus.COMPLETED,
    );
    workOrderRepo.update.mockResolvedValue({ affected: 0 });
    await expect(service.complete('wo1', { cost: 0 })).rejects.toThrow(
      '仅执行中的工单可以标记完成',
    );
    await expect(acceptance.accept('wo1', 'u1')).rejects.toThrow(
      '仅待验收工单可以验收',
    );
    await expect(service.transfer('wo1', 'u2')).rejects.toThrow(
      '仅未完成工单可以流转负责人',
    );
  });
});
