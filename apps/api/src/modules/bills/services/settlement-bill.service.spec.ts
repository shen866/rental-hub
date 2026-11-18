import { EntityManager, In } from 'typeorm';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Deposit, DepositType } from '../../leases/entities/deposit.entity';
import { Lease } from '../../leases/entities/lease.entity';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { BillItem } from '../entities/bill-item.entity';
import { PaymentAllocation } from '../entities/payment-allocation.entity';
import { PaymentsService } from './payments.service';
import {
  SettlementBillService,
  UTILITY_SUPERSEDED_BY_CHECKOUT_REASON,
} from './settlement-bill.service';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  findOneByOrFail: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn(),
  findOneByOrFail: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn().mockResolvedValue({ affected: 1 }),
});

describe('SettlementBillService', () => {
  let service: SettlementBillService;
  let billsRepo: RepoMock;
  let billItemsRepo: RepoMock;
  let leaseRepo: RepoMock;
  let paymentsRepo: RepoMock;
  let manager: EntityManager;
  let paymentsService: { refreshBillTotals: jest.Mock };
  let outbox: { record: jest.Mock };

  const lease = {
    id: 'l1',
    room: { roomNo: '101', apartment: { name: '测试公寓' } },
  } as unknown as Lease;

  beforeEach(() => {
    billsRepo = createRepoMock();
    billItemsRepo = createRepoMock();
    leaseRepo = createRepoMock();
    paymentsRepo = createRepoMock();
    const getRepository = jest.fn((entity: unknown) => {
      if (entity === Bill) return billsRepo;
      if (entity === BillItem) return billItemsRepo;
      if (entity === Lease) return leaseRepo;
      if (entity === PaymentAllocation) return paymentsRepo;
      throw new Error('unexpected repository');
    });
    manager = {
      getRepository,
      query: jest.fn().mockResolvedValue([]),
    } as unknown as EntityManager;
    paymentsService = { refreshBillTotals: jest.fn() };
    outbox = { record: jest.fn() };
    service = new SettlementBillService(
      paymentsService as unknown as PaymentsService,
      outbox as unknown as OutboxPublisher,
    );
  });

  it('创建结算账单：落账单/条目、重算总额、发布 BillGenerated', async () => {
    billsRepo.save.mockResolvedValue({
      id: 'b1',
      leaseId: 'l1',
      source: BillSource.SETTLEMENT,
    });
    billsRepo.findOneByOrFail.mockResolvedValue({
      id: 'b1',
      totalAmount: -1300,
      status: BillStatus.UNPAID,
    });

    const result = await service.createSettlementBill(
      {
        lease,
        terminateDate: new Date('2025-03-15T00:00:00Z'),
        items: [
          { category: 'RENT', name: '租金调整', amount: -500 },
          { category: 'DEPOSIT', name: '应退押金', amount: -800 },
        ] as Array<Partial<BillItem>>,
      },
      manager,
    );

    expect(billsRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        leaseId: 'l1',
        source: BillSource.SETTLEMENT,
        status: BillStatus.UNPAID,
      }),
    );
    expect(billItemsRepo.save).toHaveBeenCalledWith([
      expect.objectContaining({ billId: 'b1', name: '租金调整' }),
      expect.objectContaining({ billId: 'b1', name: '应退押金' }),
    ]);
    expect(paymentsService.refreshBillTotals).toHaveBeenCalledWith(
      'b1',
      manager,
    );
    expect(outbox.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: DomainEventType.BillGenerated,
        aggregateType: AggregateType.Bill,
        aggregateId: 'b1',
        payload: { billId: 'b1', leaseId: 'l1' },
      }),
      manager,
    );
    expect(result).toEqual({
      billId: 'b1',
      totalAmount: -1300,
      status: BillStatus.UNPAID,
    });
  });

  it('无结算条目时不建单', async () => {
    const result = await service.createSettlementBill(
      {
        lease,
        terminateDate: new Date('2025-03-15T00:00:00Z'),
        items: [],
      },
      manager,
    );

    expect(result).toBeNull();
    expect(billsRepo.save).not.toHaveBeenCalled();
    expect(outbox.record).not.toHaveBeenCalled();
  });

  it('作废结算账单：净额为零时保留历史核销流水，条目清零并置 VOID', async () => {
    billsRepo.findOne.mockResolvedValue({ id: 'b1', leaseId: 'l1' });
    paymentsRepo.findOne.mockResolvedValue({ id: 'historical-allocation' });
    await service.voidSettlementBill('b1', manager);

    expect(paymentsRepo.findOne).not.toHaveBeenCalled();
    expect(billItemsRepo.update).toHaveBeenCalledWith(
      { billId: 'b1' },
      { amount: 0 },
    );
    expect(billsRepo.update).toHaveBeenCalledWith('b1', {
      status: BillStatus.VOID,
      totalAmount: 0,
    });
  });

  it('仍有净收付的结算账单拒绝作废', async () => {
    billsRepo.findOne.mockResolvedValue({
      id: 'b1',
      leaseId: 'l1',
      paidAmount: 100,
    });

    await expect(service.voidSettlementBill('b1', manager)).rejects.toThrow(
      '结算账单仍有净收付，不能作废退租',
    );
    expect(billItemsRepo.update).not.toHaveBeenCalled();
    expect(billsRepo.update).not.toHaveBeenCalled();
  });

  it('并入待抄表账单：未确认水电条目置 0 额确认并重算账单', async () => {
    billsRepo.find.mockResolvedValue([
      {
        id: 'pb1',
        items: [
          { id: 'i-rent', category: 'RENT', confirmation: 'CONFIRMED' },
          {
            id: 'i-water',
            category: 'UTILITY',
            confirmation: 'MISSING_READING',
          },
          {
            id: 'i-power',
            category: 'UTILITY',
            confirmation: 'INVALID_READING',
          },
        ],
      },
      {
        id: 'pb2',
        items: [
          { id: 'i-rent2', category: 'RENT', confirmation: 'CONFIRMED' },
          { id: 'i-water2', category: 'UTILITY', confirmation: 'CONFIRMED' },
        ],
      },
    ]);

    const result = await service.supersedePendingUtilityBills('l1', manager);

    expect(billsRepo.find).toHaveBeenCalledWith({
      where: {
        leaseId: 'l1',
        source: In([BillSource.INITIAL, BillSource.PERIODIC]),
        status: BillStatus.PENDING,
      },
      relations: { items: true },
    });
    expect(billItemsRepo.update).toHaveBeenCalledWith('i-water', {
      confirmation: 'CONFIRMED',
      confirmationReason: UTILITY_SUPERSEDED_BY_CHECKOUT_REASON,
    });
    expect(billItemsRepo.update).toHaveBeenCalledWith('i-power', {
      confirmation: 'CONFIRMED',
      confirmationReason: UTILITY_SUPERSEDED_BY_CHECKOUT_REASON,
    });
    expect(billItemsRepo.update).toHaveBeenCalledTimes(2);
    expect(paymentsService.refreshBillTotals).toHaveBeenCalledWith(
      'pb1',
      manager,
    );
    expect(paymentsService.refreshBillTotals).toHaveBeenCalledTimes(1);
    expect(result).toEqual(['pb1']);
  });

  it('恢复并入：标记条目回到未确认并按账单重算', async () => {
    billItemsRepo.find.mockResolvedValue([
      { id: 'i-water', billId: 'pb1' },
      { id: 'i-power', billId: 'pb1' },
      { id: 'i-water2', billId: 'pb2' },
    ]);

    await service.restoreSupersededUtilityBills('l1', manager);

    expect(billItemsRepo.find).toHaveBeenCalledWith({
      where: {
        confirmationReason: UTILITY_SUPERSEDED_BY_CHECKOUT_REASON,
        bill: {
          leaseId: 'l1',
          source: In([BillSource.INITIAL, BillSource.PERIODIC]),
        },
      },
    });
    expect(billItemsRepo.update).toHaveBeenCalledWith('i-water', {
      confirmation: 'MISSING_READING',
      confirmationReason: null,
    });
    expect(billItemsRepo.update).toHaveBeenCalledTimes(3);
    expect(paymentsService.refreshBillTotals).toHaveBeenCalledWith(
      'pb1',
      manager,
    );
    expect(paymentsService.refreshBillTotals).toHaveBeenCalledWith(
      'pb2',
      manager,
    );
    expect(paymentsService.refreshBillTotals).toHaveBeenCalledTimes(2);
  });

  it('独立押金账单：整单作废并清零条目', async () => {
    billsRepo.findOne.mockResolvedValue({
      id: 'db1',
      status: BillStatus.UNPAID,
      source: BillSource.DEPOSIT,
      items: [],
      payments: [],
    });

    await service.reconcileDepositBillForCheckout(
      { id: 'd1', billId: 'db1' } as Deposit,
      manager,
    );

    expect(billItemsRepo.update).toHaveBeenCalledWith(
      { billId: 'db1' },
      { amount: 0 },
    );
    expect(billsRepo.update).toHaveBeenCalledWith('db1', {
      status: BillStatus.VOID,
      totalAmount: 0,
    });
  });

  it('首期合并账单：仅收敛押金条目，减免不保留为可退押金', async () => {
    billsRepo.findOne.mockResolvedValue({
      id: 'pb1',
      status: BillStatus.UNPAID,
      source: BillSource.INITIAL,
      openingPaidAmount: 0,
      items: [
        { id: 'i-rent', category: 'RENT', amount: 3000 },
        { id: 'i-deposit', category: 'DEPOSIT', amount: 1000 },
      ],
      allocations: [{ amount: 3000, discountAmount: 1000 }],
      payments: [],
    });

    await service.reconcileDepositBillForCheckout(
      {
        id: 'd1',
        type: DepositType.ROOM,
        billId: 'pb1',
        itemId: 'i-deposit',
      } as Deposit,
      manager,
    );

    expect(billItemsRepo.update).toHaveBeenCalledWith('i-deposit', {
      amount: 0,
    });
    expect(billsRepo.update).not.toHaveBeenCalled();
    expect(paymentsService.refreshBillTotals).toHaveBeenCalledWith(
      'pb1',
      manager,
    );
  });
});
