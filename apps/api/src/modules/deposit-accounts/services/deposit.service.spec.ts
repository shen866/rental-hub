import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../entities/deposit-transaction.entity';
import { Deposit, DepositType } from '../entities/deposit.entity';
import { KeyRecord } from '../../leases/entities/key-record.entity';
import { DepositService } from './deposit.service';

type RepoMock = {
  findAndCount: jest.Mock;
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  findAndCount: jest.fn(),
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
  delete: jest.fn(),
});

describe('DepositService（押金写入与退租处置）', () => {
  let service: DepositService;
  let depositsRepo: RepoMock;
  let transactionsRepo: RepoMock;
  let keyRepo: RepoMock;
  let manager: EntityManager;
  let outbox: { record: jest.Mock };

  beforeEach(() => {
    keyRepo = createRepoMock();
    depositsRepo = createRepoMock();
    transactionsRepo = createRepoMock();
    const getRepository = jest.fn((entity: unknown) => {
      if (entity === KeyRecord) return keyRepo;
      if (entity === Deposit) return depositsRepo;
      if (entity === DepositTransaction) return transactionsRepo;
      throw new Error('unexpected repository');
    });
    manager = { getRepository } as unknown as EntityManager;
    const dataSource = { getRepository } as unknown as DataSource;
    outbox = { record: jest.fn() };
    service = new DepositService(
      dataSource,
      outbox as unknown as OutboxPublisher,
    );
  });

  it('一次核对同账单的全部钥匙押金，关联发放记录时拒绝冲正', async () => {
    depositsRepo.find.mockResolvedValue([
      { id: 'a', type: DepositType.KEY },
      { id: 'b', type: DepositType.KEY },
    ]);
    keyRepo.find.mockResolvedValue([{ depositId: 'b' }]);
    await expect(
      service.assertReversibleByBill('bill', manager),
    ).rejects.toThrow('发放钥匙的押金请通过退还钥匙办理');
    expect(keyRepo.find).toHaveBeenCalledTimes(1);
    expect(keyRepo.find.mock.calls[0][0].where.depositId.value).toEqual([
      'a',
      'b',
    ]);
  });
  it('先分页押金再补流水，保留主记录顺序和无流水的押金', async () => {
    depositsRepo.findAndCount.mockResolvedValue([
      [{ id: 'b' }, { id: 'a' }],
      3,
    ]);
    const rows = [
      { id: 't1', depositId: 'a' },
      { id: 't2', depositId: 'a' },
    ];
    transactionsRepo.find.mockResolvedValue(rows);
    const page = await service.list({ page: 1, pageSize: 2 });
    expect(page).toEqual({
      total: 3,
      items: [
        { id: 'b', transactions: [] },
        { id: 'a', transactions: rows },
      ],
    });
    const options = depositsRepo.findAndCount.mock.calls[0][0];
    expect(options.relations).not.toHaveProperty('transactions');
    expect(options.order).toEqual({ createdAt: 'DESC', id: 'DESC' });
    expect(transactionsRepo.find).toHaveBeenCalledTimes(1);
    expect(
      transactionsRepo.find.mock.calls[0][0].where.depositId.value,
    ).toEqual(['b', 'a']);
    expect(transactionsRepo.find.mock.calls[0][0].order).toEqual({
      createdAt: 'ASC',
      id: 'ASC',
    });
  });
  it('越界页保留总数且不查流水', async () => {
    depositsRepo.findAndCount.mockResolvedValue([[], 3]);
    expect(await service.list({ page: 3, pageSize: 2 })).toEqual({
      total: 3,
      items: [],
    });
    expect(transactionsRepo.find).not.toHaveBeenCalled();
  });
  it('账单关联押金时更新 billId', async () => {
    await service.linkToBill('d1', { billId: 'b1' }, manager);
    expect(depositsRepo.update).toHaveBeenCalledWith('d1', {
      billId: 'b1',
    });
  });

  it.each([
    ['退付', { refundedAmount: 100, deductedAmount: 0 }],
    ['扣减/结转', { refundedAmount: 0, deductedAmount: 100 }],
  ])('退款或冲正前拒绝已%s的关联押金', async (_action, snapshot) => {
    depositsRepo.find.mockResolvedValue([
      { id: 'd1', billId: 'b1', ...snapshot },
    ]);

    await expect(service.assertReversibleByBill('b1', manager)).rejects.toThrow(
      BadRequestException,
    );
    expect(depositsRepo.find).toHaveBeenCalledWith({
      where: { billId: 'b1' },
      lock: { mode: 'pessimistic_write' },
    });
  });

  it('未退付/未结转的关联押金允许冲正', async () => {
    depositsRepo.find.mockResolvedValue([
      { id: 'd1', billId: 'b1', refundedAmount: 0, deductedAmount: 0 },
    ]);
    await expect(
      service.assertReversibleByBill('b1', manager),
    ).resolves.toBeUndefined();
  });

  it('退租押金退付：记 REFUND 流水并发布 DepositSettled', async () => {
    const record = jest
      .spyOn(service, 'recordTransaction')
      .mockResolvedValue({} as DepositTransaction);

    await service.refundForCheckout(
      {
        depositId: 'd1',
        leaseId: 'l1',
        amount: 1000,
        method: PaymentMethod.CASH,
        operatorId: 'u1',
        checkoutId: 'c1',
      },
      manager,
    );

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        depositId: 'd1',
        type: DepositTransactionType.REFUND,
        amount: 1000,
        method: PaymentMethod.CASH,
        operatorId: 'u1',
        checkoutId: 'c1',
      }),
      manager,
    );
    expect(outbox.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: DomainEventType.DepositSettled,
        aggregateType: AggregateType.Deposit,
        aggregateId: 'd1',
        payload: { depositId: 'd1', leaseId: 'l1' },
      }),
      manager,
    );
  });
});
