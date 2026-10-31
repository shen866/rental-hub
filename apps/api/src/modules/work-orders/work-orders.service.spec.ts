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
  function setup(costBearer: CostBearer) {
    const order = {
      id: 'wo1',
      roomId: 'r1',
      type: WorkOrderType.REPAIR,
      description: '维修水管',
      assignee: '师傅',
      status: WorkOrderStatus.ASSIGNED,
      createdById: 'u1',
    };
    const workOrderRepo = {
      findOne: jest.fn().mockResolvedValue(order),
      update: jest.fn(),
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
    return { service, workOrderRepo, billing, expenses, costBearer };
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
      '维修水管',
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
});
