import { DataSource } from 'typeorm';
import { User } from '../identity/entities/user.entity';
import { SetupService } from '../setup';
import {
  WorkOrder,
  WorkOrderStatus,
  WorkOrderType,
} from './entities/work-order.entity';
import { WorkOrdersService } from './work-orders.service';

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
      findOneBy: jest.fn().mockResolvedValue({ id: 'u2', username: '维修员' }),
    };
    const manager = {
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
      createUnpaid: jest.fn().mockResolvedValue({ id: 'e1' }),
    };
    const settings = {
      getSystemSettings: jest.fn().mockResolvedValue({
        meterReadingReminderDays: 7,
        skipWorkOrderAcceptance,
      }),
    };
    const service = new WorkOrdersService(
      dataSource,
      expenses as never,
      settings as unknown as SetupService,
    );
    return { service, workOrderRepo, userRepo, expenses, order };
  }

  it('执行完成登记未付款支出并进入待验收', async () => {
    const { service, workOrderRepo, expenses } = setup();
    await service.complete('wo1', { cost: 200 });
    expect(expenses.createUnpaid).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 200, payee: '管家' }),
      'u1',
      expect.anything(),
    );
    expect(workOrderRepo.update).toHaveBeenCalledWith(
      'wo1',
      expect.objectContaining({
        status: WorkOrderStatus.PENDING_ACCEPTANCE,
        expenseId: 'e1',
      }),
    );
  });

  it('跳过验收时无支出工单直接完成', async () => {
    const { service, workOrderRepo, expenses } = setup(
      WorkOrderStatus.IN_PROGRESS,
      true,
    );
    await service.complete('wo1', {});
    expect(expenses.createUnpaid).not.toHaveBeenCalled();
    expect(workOrderRepo.update).toHaveBeenCalledWith(
      'wo1',
      expect.objectContaining({
        cost: 0,
        expenseId: null,
        status: WorkOrderStatus.COMPLETED,
        completedAt: expect.any(Date),
      }),
    );
  });

  it('待验收工单验收后记录验收人和完成时间', async () => {
    const { service, workOrderRepo } = setup(
      WorkOrderStatus.PENDING_ACCEPTANCE,
    );
    await service.accept('wo1', 'u1');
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
      { assigneeId: 'u2', assignee: '维修员' },
    );
  });

  it('已完成工单不能再次执行、验收或流转', async () => {
    const { service, workOrderRepo } = setup(WorkOrderStatus.COMPLETED);
    workOrderRepo.update.mockResolvedValue({ affected: 0 });
    await expect(service.complete('wo1', {})).rejects.toThrow(
      '仅执行中的工单可以标记完成',
    );
    await expect(service.accept('wo1', 'u1')).rejects.toThrow(
      '仅待验收工单可以验收',
    );
    await expect(service.transfer('wo1', 'u2')).rejects.toThrow(
      '仅未完成工单可以流转负责人',
    );
  });
});
