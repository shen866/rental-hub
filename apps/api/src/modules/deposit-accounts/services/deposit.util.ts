import { addMoney, subMoney } from '../../../common/utils/money.util';

/** 押金按流水汇总后的金额快照 */
export type DepositMoneySnapshot = {
  paidAmount: number;
  deductedAmount: number;
  refundedAmount: number;
};

/** 实收扣除已扣和已退（房东侧为已回收）的金额。 */
export function depositAvailable(deposit: DepositMoneySnapshot) {
  return subMoney(
    subMoney(deposit.paidAmount, deposit.deductedAmount),
    deposit.refundedAmount,
  );
}

/** 押金状态的五个落点（租客押金与房东押金各自传入自己的枚举值） */
export type DepositStatusOptions<S> = {
  unpaid: S;
  deducted: S;
  refunded: S;
  partial: S;
  paid: S;
};

/** 流水类型到三个金额桶的映射（租客押金 CHARGE/REFUND，房东押金 PAY/RECOVER） */
export type DepositTransactionBuckets<T> = {
  paid: T;
  deducted: T;
  refunded: T;
};

/**
 * 按流水类型分桶汇总押金的三类金额（流水是唯一事实源）。
 * 租客押金与房东押金共用同一算法，仅枚举映射不同。
 */
export const summarizeDepositTransactions = <T>(
  transactions: Array<{ type: T; amount: number }>,
  buckets: DepositTransactionBuckets<T>,
): DepositMoneySnapshot => {
  const sumOf = (type: T) =>
    addMoney(
      ...transactions
        .filter((transaction) => transaction.type === type)
        .map((transaction) => transaction.amount),
    );
  return {
    paidAmount: sumOf(buckets.paid),
    deductedAmount: sumOf(buckets.deducted),
    refundedAmount: sumOf(buckets.refunded),
  };
};

/**
 * 押金状态判定（§4.3 判定表，租客/房东押金共用）：
 * 未收 → UNPAID；处置（扣+退）达实收 → 有扣减优先 DEDUCTED、否则 REFUNDED；
 * 未收满 → PARTIAL；否则 PAID。
 */
export const resolveDepositStatus = <S>(
  snapshot: DepositMoneySnapshot,
  expectedAmount: number,
  statuses: DepositStatusOptions<S>,
): S => {
  const disposed = addMoney(snapshot.deductedAmount, snapshot.refundedAmount);
  if (snapshot.paidAmount === 0) return statuses.unpaid;
  if (disposed >= snapshot.paidAmount && snapshot.deductedAmount > 0)
    return statuses.deducted;
  if (disposed >= snapshot.paidAmount) return statuses.refunded;
  if (snapshot.paidAmount < expectedAmount) return statuses.partial;
  return statuses.paid;
};
