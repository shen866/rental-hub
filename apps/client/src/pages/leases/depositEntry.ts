import type { DepositTransaction } from '@rental-hub/api-client';

const actions = { CHARGE: '收取', REFUND: '退还', DEDUCT: '抵扣' };

const reversals = {
  CHARGE: '收款冲回',
  REFUND: '退还冲回',
  DEDUCT: '抵扣冲回',
};

/** 负向流水按冲回方向展示，账单退款和整笔冲正都可能冲回收款。 */
export function depositEntry(row: Pick<DepositTransaction, 'type' | 'amount'>) {
  const labels = row.amount < 0 ? reversals : actions;
  return { action: labels[row.type], amount: Math.abs(row.amount) };
}
