import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, EntityManager, MoreThanOrEqual } from 'typeorm';
import { DomainEventBus } from './domain-event-bus.service';
import { OutboxDispatcher } from './outbox-dispatcher.service';
import { OutboxEvent, OutboxStatus } from './outbox-event.entity';

type RepoMock = {
  createQueryBuilder: jest.Mock;
  update: jest.Mock;
  findOneBy: jest.Mock;
  findOneByOrFail: jest.Mock;
};

type QbMock = {
  where: jest.Mock;
  andWhere: jest.Mock;
  orderBy: jest.Mock;
  take: jest.Mock;
  setLock: jest.Mock;
  getMany: jest.Mock;
};

const buildEvent = (overrides: Partial<OutboxEvent> = {}): OutboxEvent =>
  ({
    id: 'evt1',
    eventType: 'lease.signed',
    aggregateType: 'lease',
    aggregateId: 'l1',
    payload: { leaseId: 'l1' },
    status: OutboxStatus.PENDING,
    attempts: 0,
    createdAt: new Date('2026-08-27T00:00:00Z'),
    ...overrides,
  }) as OutboxEvent;

describe('OutboxDispatcher', () => {
  let dispatcher: OutboxDispatcher;
  let repo: RepoMock;
  let qb: QbMock;
  let bus: { deliver: jest.Mock };
  let dataSource: {
    manager: { query: jest.Mock };
    query: jest.Mock;
    transaction: jest.Mock;
    getRepository: jest.Mock;
  };

  beforeEach(async () => {
    qb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn(),
    };
    repo = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      findOneBy: jest.fn(),
      findOneByOrFail: jest.fn(),
    };
    bus = { deliver: jest.fn().mockResolvedValue(undefined) };
    // 关键：领取查询必须走 dataSource.transaction（FOR UPDATE 需事务内执行）
    dataSource = {
      manager: {
        query: jest
          .fn()
          .mockResolvedValue([{ apartmentId: 'a', accessVersion: 0 }]),
      },
      query: jest.fn().mockResolvedValue([{ id: 'claim' }]),
      transaction: jest.fn((cb: (manager: EntityManager) => unknown) =>
        cb({ getRepository: () => repo } as never),
      ),
      getRepository: jest.fn().mockReturnValue(repo),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OutboxDispatcher,
        { provide: DataSource, useValue: dataSource },
        { provide: DomainEventBus, useValue: bus },
      ],
    }).compile();
    dispatcher = module.get(OutboxDispatcher);
  });

  it('领取在事务内执行（FOR UPDATE 行锁需要事务），并只认领 PENDING/FAILED 且未达重试上限的事件', async () => {
    qb.getMany.mockResolvedValue([buildEvent()]);
    await dispatcher.dispatchPending();
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(repo.createQueryBuilder).toHaveBeenCalledWith('event');
    expect(qb.where).toHaveBeenCalledWith('event.status IN (:...statuses)', {
      statuses: [OutboxStatus.PENDING, OutboxStatus.FAILED],
    });
    expect(qb.andWhere).toHaveBeenCalledWith('event.attempts < :max', {
      max: OutboxDispatcher.MAX_ATTEMPTS,
    });
    expect(qb.setLock).toHaveBeenCalledWith('pessimistic_write');
  });

  it('投递成功：调用总线 deliver 并标记 DISPATCHED', async () => {
    const event = buildEvent();
    qb.getMany.mockResolvedValue([event]);
    const delivered = await dispatcher.dispatchPending();
    expect(delivered).toBe(1);
    expect(bus.deliver).toHaveBeenCalledWith(
      'lease.signed',
      { leaseId: 'l1' },
      {
        eventId: 'evt1',
        eventType: 'lease.signed',
        occurredAt: event.createdAt,
      },
    );
    expect(repo.update).toHaveBeenCalledWith('evt1', {
      status: OutboxStatus.DISPATCHED,
      dispatchedAt: expect.any(Date),
      attempts: 1,
      lastError: null,
    });
  });

  it('投递失败：attempts+1 并回到 PENDING，可重试', async () => {
    bus.deliver.mockRejectedValue(new Error('订阅者异常'));
    qb.getMany.mockResolvedValue([buildEvent()]);
    const delivered = await dispatcher.dispatchPending();
    expect(delivered).toBe(0); // 失败不计入成功条数，但不向上抛出
    expect(repo.update).toHaveBeenCalledWith('evt1', {
      attempts: 1,
      status: OutboxStatus.PENDING,
      lastError: expect.stringMatching(/^Error .*outbox-dispatcher/),
    });
  });

  it('达到最大尝试次数后标记 FAILED，等待人工补投', async () => {
    bus.deliver.mockRejectedValue(new Error('持久性故障'));
    qb.getMany.mockResolvedValue([
      buildEvent({ attempts: OutboxDispatcher.MAX_ATTEMPTS - 1 }),
    ]);
    await dispatcher.dispatchPending();
    expect(repo.update).toHaveBeenCalledWith('evt1', {
      attempts: OutboxDispatcher.MAX_ATTEMPTS,
      status: OutboxStatus.FAILED,
      lastError: expect.stringMatching(/^Error .*outbox-dispatcher/),
    });
  });

  it('单条失败不阻塞同批其它事件', async () => {
    bus.deliver
      .mockRejectedValueOnce(new Error('bad'))
      .mockResolvedValueOnce(undefined);
    qb.getMany.mockResolvedValue([
      buildEvent({ id: 'evt1' }),
      buildEvent({ id: 'evt2' }),
    ]);
    const delivered = await dispatcher.dispatchPending();
    expect(delivered).toBe(1);
    expect(bus.deliver).toHaveBeenCalledTimes(2);
    expect(repo.update).toHaveBeenCalledWith('evt1', {
      attempts: 1,
      status: OutboxStatus.PENDING,
      lastError: expect.stringMatching(/^Error .*outbox-dispatcher/),
    });
    expect(repo.update).toHaveBeenCalledWith('evt2', {
      status: OutboxStatus.DISPATCHED,
      dispatchedAt: expect.any(Date),
      attempts: 1,
      lastError: null,
    });
  });

  it('真实总线的异步订阅者失败时保留事件待重试', async () => {
    const realBus = new DomainEventBus();
    realBus.subscribe('lease.signed', async () => {
      await Promise.resolve();
      throw new Error('异步订阅者异常');
    });
    const realDispatcher = new OutboxDispatcher(dataSource as never, realBus);
    qb.getMany.mockResolvedValue([buildEvent()]);

    const delivered = await realDispatcher.dispatchPending();

    expect(delivered).toBe(0);
    expect(repo.update).toHaveBeenCalledWith('evt1', {
      attempts: 1,
      status: OutboxStatus.PENDING,
      lastError: expect.stringMatching(/^Error .*outbox-dispatcher/),
    });
  });

  it('异步处理失败后再次投递成功时标记为已投递', async () => {
    const realBus = new DomainEventBus();
    const handler = jest
      .fn()
      .mockRejectedValueOnce(new Error('暂时失败'))
      .mockResolvedValueOnce(undefined);
    realBus.subscribe('lease.signed', handler);
    const realDispatcher = new OutboxDispatcher(dataSource as never, realBus);
    qb.getMany
      .mockResolvedValueOnce([buildEvent()])
      .mockResolvedValueOnce([buildEvent({ attempts: 1 })]);

    expect(await realDispatcher.dispatchPending()).toBe(0);
    expect(await realDispatcher.dispatchPending()).toBe(1);

    expect(handler).toHaveBeenCalledTimes(2);
    expect(repo.update).toHaveBeenNthCalledWith(2, 'evt1', {
      status: OutboxStatus.DISPATCHED,
      dispatchedAt: expect.any(Date),
      attempts: 2,
      lastError: null,
    });
  });

  it('人工重放以 FAILED 为条件恢复 PENDING，并开启新的重试预算', async () => {
    const replayed = buildEvent({
      status: OutboxStatus.PENDING,
      lastError: '持久性故障',
    });
    repo.findOneByOrFail.mockResolvedValue(replayed);
    const schedule = jest
      .spyOn(
        dispatcher as unknown as { scheduleDispatch: () => void },
        'scheduleDispatch',
      )
      .mockImplementation(() => {});

    await expect(dispatcher.replayFailed('evt1', jest.fn())).resolves.toBe(
      replayed,
    );

    expect(repo.update).toHaveBeenCalledWith(
      {
        id: 'evt1',
        status: OutboxStatus.FAILED,
        attempts: MoreThanOrEqual(OutboxDispatcher.MAX_ATTEMPTS),
      },
      { status: OutboxStatus.PENDING, attempts: 0, dispatchedAt: null },
    );
    expect(schedule).toHaveBeenCalled();
  });

  it('非 FAILED 事件不能重放', async () => {
    repo.update.mockResolvedValue({ affected: 0 });
    repo.findOneBy.mockResolvedValue(
      buildEvent({ status: OutboxStatus.DISPATCHED }),
    );

    await expect(dispatcher.replayFailed('evt1', jest.fn())).rejects.toThrow(
      '仅投递失败的事件可以重放',
    );
  });
});
