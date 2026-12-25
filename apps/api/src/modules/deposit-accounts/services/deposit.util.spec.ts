import {
  DepositMoneySnapshot,
  DepositTransactionBuckets,
  resolveDepositStatus,
  summarizeDepositTransactions,
} from './deposit.util';

describe('summarizeDepositTransactions', () => {
  type TxType = 'CHARGE' | 'DEDUCT' | 'REFUND';
  const tx = (type: TxType, amount: number) => ({ type, amount });
  const buckets = {
    paid: 'CHARGE',
    deducted: 'DEDUCT',
    refunded: 'REFUND',
  } as const satisfies DepositTransactionBuckets<TxType>;

  it('按类型分桶汇总三类金额', () => {
    const snapshot = summarizeDepositTransactions<TxType>(
      [
        tx('CHARGE', 1000),
        tx('CHARGE', 500),
        tx('DEDUCT', 200),
        tx('REFUND', 300),
      ],
      buckets,
    );
    expect(snapshot).toEqual({
      paidAmount: 1500,
      deductedAmount: 200,
      refundedAmount: 300,
    });
  });

  it('无流水时三类金额为 0', () => {
    const snapshot: DepositMoneySnapshot = summarizeDepositTransactions<TxType>(
      [],
      buckets,
    );
    expect(snapshot).toEqual({
      paidAmount: 0,
      deductedAmount: 0,
      refundedAmount: 0,
    });
  });
});

describe('resolveDepositStatus', () => {
  const statuses = {
    unpaid: 'UNPAID',
    deducted: 'DEDUCTED',
    refunded: 'REFUNDED',
    partial: 'PARTIAL',
    paid: 'PAID',
  } as const;
  const snapshot = (paid = 0, deducted = 0, refunded = 0) => ({
    paidAmount: paid,
    deductedAmount: deducted,
    refundedAmount: refunded,
  });

  it('未收 → UNPAID', () => {
    expect(resolveDepositStatus(snapshot(), 1000, statuses)).toBe('UNPAID');
  });

  it('处置达实收且有扣减 → DEDUCTED（优先于 REFUNDED）', () => {
    expect(resolveDepositStatus(snapshot(1000, 400, 600), 1000, statuses)).toBe(
      'DEDUCTED',
    );
  });

  it('处置达实收且无扣减 → REFUNDED', () => {
    expect(resolveDepositStatus(snapshot(1000, 0, 1000), 1000, statuses)).toBe(
      'REFUNDED',
    );
  });

  it('未收满 → PARTIAL', () => {
    expect(resolveDepositStatus(snapshot(500), 1000, statuses)).toBe('PARTIAL');
  });

  it('收满且无处置 → PAID', () => {
    expect(resolveDepositStatus(snapshot(1000), 1000, statuses)).toBe('PAID');
  });
});
