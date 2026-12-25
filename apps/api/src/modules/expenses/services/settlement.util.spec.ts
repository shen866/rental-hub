import {
  allocateOldestFirst,
  resolveSettlementStatus,
} from './settlement.util';

describe('allocateOldestFirst', () => {
  it('实收优先填满旧对象，再流向后续对象', () => {
    const { allocations } = allocateOldestFirst(
      [
        { id: 'a', remaining: 100 },
        { id: 'b', remaining: 100 },
      ],
      150,
    );
    expect(allocations).toEqual([
      { targetId: 'a', amount: 100, discount: 0 },
      { targetId: 'b', amount: 50, discount: 0 },
    ]);
  });

  it('减免补同一对象实收后的尾差', () => {
    const { allocations } = allocateOldestFirst(
      [{ id: 'a', remaining: 100 }],
      80,
      20,
    );
    expect(allocations).toEqual([{ targetId: 'a', amount: 80, discount: 20 }]);
  });

  it('实收耗尽后减免单独流向后续对象', () => {
    const { allocations } = allocateOldestFirst(
      [
        { id: 'a', remaining: 100 },
        { id: 'b', remaining: 100 },
      ],
      100,
      30,
    );
    expect(allocations).toEqual([
      { targetId: 'a', amount: 100, discount: 0 },
      { targetId: 'b', amount: 0, discount: 30 },
    ]);
  });

  it('减免不超过该对象剩余应收', () => {
    const { allocations } = allocateOldestFirst(
      [{ id: 'a', remaining: 50 }],
      0,
      30,
    );
    expect(allocations).toEqual([{ targetId: 'a', amount: 0, discount: 30 }]);
  });

  it('剩余应收为 0 的对象跳过分摊并进入已结清名单', () => {
    const { allocations, settledTargetIds } = allocateOldestFirst(
      [
        { id: 'settled', remaining: 0 },
        { id: 'a', remaining: 40 },
      ],
      100,
    );
    expect(allocations).toEqual([{ targetId: 'a', amount: 40, discount: 0 }]);
    expect(settledTargetIds).toEqual(['settled']);
  });

  it('无分摊对象时返回空结果', () => {
    const { allocations, settledTargetIds } = allocateOldestFirst([], 100, 5);
    expect(allocations).toEqual([]);
    expect(settledTargetIds).toEqual([]);
  });
});

describe('resolveSettlementStatus', () => {
  enum Status {
    UNPAID = 'UNPAID',
    PAID = 'PAID',
    VOID = 'VOID',
    PENDING = 'PENDING',
  }

  const options = {
    frozenStatuses: [Status.VOID, Status.PENDING] as const,
    totalAmount: 100,
    paidStatus: Status.PAID,
    unpaidStatus: Status.UNPAID,
  };

  it('累计收付覆盖总额时置已结清', () => {
    expect(
      resolveSettlementStatus(Status.UNPAID, { ...options, paidAmount: 100 }),
    ).toBe(Status.PAID);
  });

  it('未收齐时置未结清', () => {
    expect(
      resolveSettlementStatus(Status.UNPAID, { ...options, paidAmount: 99 }),
    ).toBe(Status.UNPAID);
  });

  it('终态/挂起状态原样保持', () => {
    expect(
      resolveSettlementStatus(Status.VOID, { ...options, paidAmount: 100 }),
    ).toBe(Status.VOID);
    expect(
      resolveSettlementStatus(Status.PENDING, { ...options, paidAmount: 0 }),
    ).toBe(Status.PENDING);
  });
});
