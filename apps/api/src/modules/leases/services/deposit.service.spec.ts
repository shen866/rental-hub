import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../entities/deposit-transaction.entity';
import { Deposit } from '../entities/deposit.entity';
import { DepositService } from './deposit.service';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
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
  let manager: EntityManager;
  let outbox: { record: jest.Mock };

  beforeEach(() => {
    depositsRepo = createRepoMock();
    transactionsRepo = createRepoMock();
    const getRepository = jest.fn((entity: unknown) => {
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

  it('账单关联押金时更新 billId/itemId', async () => {
    await service.linkToBill('d1', { billId: 'b1', itemId: 'i1' }, manager);
    expect(depositsRepo.update).toHaveBeenCalledWith('d1', {
      billId: 'b1',
      itemId: 'i1',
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

  it('结算作废：按验收单只负冲正额退付流水', async () => {
    transactionsRepo.find.mockResolvedValue([
      {
        id: 'tx1',
        depositId: 'd1',
        type: DepositTransactionType.REFUND,
        amount: 1000,
        method: PaymentMethod.CASH,
      },
      {
        id: 'tx2',
        depositId: 'd1',
        type: DepositTransactionType.REFUND,
        amount: -1000,
        method: PaymentMethod.CASH,
      },
    ]);
    const record = jest
      .spyOn(service, 'recordTransaction')
      .mockResolvedValue({} as DepositTransaction);

    await service.reverseCheckoutRefunds('c1', manager);

    expect(transactionsRepo.find).toHaveBeenCalledWith({
      where: { checkoutId: 'c1' },
    });
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        depositId: 'd1',
        type: DepositTransactionType.REFUND,
        amount: -1000,
        checkoutId: 'c1',
        note: '结算作废冲回',
      }),
      manager,
    );
  });
});
