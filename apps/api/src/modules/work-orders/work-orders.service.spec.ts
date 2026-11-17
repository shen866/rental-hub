import { DataSource } from 'typeorm';
import { Room } from '../apartments/entities/room.entity';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import {
  CostBearer,
  WorkOrderStatus,
  WorkOrderType,
} from './entities/work-order.entity';
import { WorkOrder } from './entities/work-order.entity';
import { WorkOrdersService } from './work-orders.service';

describe('WorkOrdersService', () => {
  function setup(
    costBearer: CostBearer,
    initialStatus = WorkOrderStatus.ASSIGNED,
  ) {
    const order = {
      id: 'wo1',
      roomId: 'r1',
      type: WorkOrderType.REPAIR,
      description: '维修水管',
      assignee: '师傅',
      status: initialStatus,
      createdById: 'u1',
    };
    const workOrderRepo = {
      findOne: jest.fn().mockResolvedValue(order),
      findOneBy: jest.fn().mockResolvedValue(order),
      existsBy: jest.fn().mockResolvedValue(true),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const roomRepo = {
      findOneOrFail: jest
        .fn()
        .mockResolvedValue({ id: 'r1', apartmentId: 'a1' }),
    };
    const leaseRepo = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'l1', status: LeaseStatus.ACTIVE }),
    };
    const manager = {
      getRepository: (entity: unknown) => {
        if (entity === WorkOrder) return workOrderRepo;
        if (entity === Room) return roomRepo;
        if (entity === Lease) return leaseRepo;
        throw new Error('unexpected repository');
      },
    };
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
      getRepository: jest.fn(() => workOrderRepo),
    } as unknown as DataSource;
    const billing = {
      createWorkOrderBill: jest.fn().mockResolvedValue({ id: 'b1' }),
    };
    const expenses = {
      createUnpaid: jest.fn().mockResolvedValue({ id: 'e1' }),
    };
    const service = new WorkOrdersService(
      dataSource,
      billing as never,
      expenses as never,
    );
    return { service, workOrderRepo, billing, expenses, costBearer, order };
  }

  it('房东承担费用时生成未付款应付并完成工单', async () => {
    const { service, workOrderRepo, billing, expenses, costBearer } = setup(
      CostBearer.LANDLORD,
    );
    await service.complete('wo1', { cost: 200, costBearer });
    expect(expenses.createUnpaid).toHaveBeenCalled();
    expect(billing.createWorkOrderBill).not.toHaveBeenCalled();
    expect(workOrderRepo.update).toHaveBeenCalledWith(
      'wo1',
      expect.objectContaining({
        status: WorkOrderStatus.COMPLETED,
        expenseId: 'e1',
        billId: null,
      }),
    );
  });

  it('租客承担费用时生成应收并完成工单', async () => {
    const { service, workOrderRepo, billing, expenses, costBearer } = setup(
      CostBearer.TENANT,
    );
    await service.complete('wo1', { cost: 200, costBearer });
    expect(billing.createWorkOrderBill).toHaveBeenCalledWith(
      'l1',
      'wo1',
      200,
      { name: '维修费', description: '维修水管' },
      expect.anything(),
    );
    expect(expenses.createUnpaid).not.toHaveBeenCalled();
    expect(workOrderRepo.update).toHaveBeenCalledWith(
      'wo1',
      expect.objectContaining({
        status: WorkOrderStatus.COMPLETED,
        billId: 'b1',
        expenseId: null,
      }),
    );
  });

  it('派单使用 REPORTED 条件更新，旧快照不能覆盖后续终态', async () => {
    const { service, workOrderRepo } = setup(
      CostBearer.LANDLORD,
      WorkOrderStatus.REPORTED,
    );

    await service.assign('wo1', '新师傅');

    expect(workOrderRepo.update).toHaveBeenCalledWith(
      { id: 'wo1', status: WorkOrderStatus.REPORTED },
      { assignee: '新师傅', status: WorkOrderStatus.ASSIGNED },
    );
  });

  it('派单条件未命中时拒绝，不再按 ID 回写状态', async () => {
    const { service, workOrderRepo } = setup(
      CostBearer.LANDLORD,
      WorkOrderStatus.COMPLETED,
    );
    workOrderRepo.update.mockResolvedValue({ affected: 0 });

    await expect(service.assign('wo1', '新师傅')).rejects.toThrow(
      '仅待派单工单可以派单',
    );
  });

  it.each([WorkOrderStatus.REPORTED, WorkOrderStatus.ASSIGNED])(
    '%s 工单可以原子取消',
    async (status) => {
      const { service, workOrderRepo } = setup(CostBearer.LANDLORD, status);

      await service.cancel('wo1');

      expect(workOrderRepo.update).toHaveBeenCalledWith(
        { id: 'wo1', status: expect.anything() },
        { status: WorkOrderStatus.CANCELLED },
      );
    },
  );

  it('已完工工单不能取消', async () => {
    const { service, workOrderRepo } = setup(
      CostBearer.LANDLORD,
      WorkOrderStatus.COMPLETED,
    );
    workOrderRepo.update.mockResolvedValue({ affected: 0 });

    await expect(service.cancel('wo1')).rejects.toThrow(
      '仅待派单或待完工工单可以取消',
    );
  });
});
