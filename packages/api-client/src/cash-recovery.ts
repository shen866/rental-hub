import type {
  RecordLeasePaymentDto,
  SettleCheckoutDto,
} from './generated/models';
import { leasePaymentsControllerRecordLeasePayment } from './generated/lease-payments/lease-payments';
import { paymentsControllerList } from './generated/payments/payments';
import {
  leasesControllerSettleCheckoutPlan,
  leasesControllerPrepareCheckoutBills,
} from './generated/leases/leases';
import { checkoutsControllerList } from './generated/checkouts/checkouts';
import { ApiError } from './custom-instance';

type Collection = {
  kind: 'collection';
  leaseId: string;
  requestId: string;
  amount: number;
  method: RecordLeasePaymentDto['method'];
  statementId: string;
};
type Settlement = {
  kind: 'settlement';
  leaseId: string;
  amount: number;
  attempt: string;
};
type Receipt = Collection | Settlement;

/** 仅保存重放必需的业务标识和金额。按会员身份分区，不持久化令牌、租客信息和备注。 */
export function pendingCash(membershipId: string) {
  const prefix = 'pending:' + membershipId + ':';
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const raw = localStorage.getItem(key);
    if (!raw?.startsWith('{')) continue;
    let receipt: Receipt;
    try {
      receipt = JSON.parse(raw) as Receipt;
    } catch {
      continue;
    }
    if (
      !receipt ||
      typeof receipt.leaseId !== 'string' ||
      !Number.isFinite(receipt.amount)
    )
      continue;
    if (receipt.kind === 'collection' || receipt.kind === 'settlement')
      return { key, raw, receipt };
  }
}

/** 交易只在所属公寓发起和核对。只有原收款意图可重放，结算必须重新试算。 */
export function cashOperations(
  membershipId: string,
  options: (receipt?: string) => RequestInit,
  assertCurrent: () => void,
) {
  /** 仅保存指定整单的原始收款参数，不读取后续改动的表单。 */
  function collect(input: Omit<Collection, 'kind'>) {
    const { leaseId, requestId, amount, method, statementId } = input;
    const receipt: Collection = {
      kind: 'collection',
      leaseId,
      requestId,
      amount,
      method,
      statementId,
    };
    return leasePaymentsControllerRecordLeasePayment(
      leaseId,
      { requestId, amount, method, statementIds: [statementId] },
      options(JSON.stringify(receipt)),
    );
  }
  /** 结算不自动重放，每次确认独立标记。 */
  function settle(
    leaseId: string,
    data: SettleCheckoutDto & { expectedNetAmount: number },
  ) {
    const receipt: Settlement = {
      kind: 'settlement',
      leaseId,
      amount: data.expectedNetAmount,
      attempt: crypto.randomUUID(),
    };
    return leasesControllerSettleCheckoutPlan(
      leaseId,
      data,
      options(JSON.stringify(receipt)),
    );
  }
  /** 查询失败、会话变化或交易不符均保留原凭据。查不到流水不能推断收款失败。 */
  async function reconcile() {
    assertCurrent();
    const pending = pendingCash(membershipId);
    if (!pending) throw new ApiError(409, '待核对交易已变化，请刷新', null);
    const { key, raw, receipt } = pending;
    const { leaseId, amount } = receipt;
    let matched = false;
    if (receipt.kind === 'collection') {
      const { data } = await paymentsControllerList(
        { requestId: receipt.requestId },
        options(),
      );
      matched = data.items.some(
        (row) =>
          row.requestId === receipt.requestId &&
          row.leaseId === leaseId &&
          row.amount === amount &&
          row.method === receipt.method,
      );
    } else {
      const { data } = await checkoutsControllerList(
        { leaseId, status: 'SETTLED' },
        options(),
      );
      matched = data.items.some(
        (row) =>
          row.leaseId === leaseId &&
          row.settlement?.settlementNetAmount === amount,
      );
    }
    assertCurrent();
    if (localStorage.getItem(key) !== raw)
      throw new ApiError(409, '待核对交易已变化，请刷新', null);
    if (matched) localStorage.removeItem(key);
    return { matched, receipt };
  }
  /** 只有原租约仍可结算并在锁内通过补账校验，才允许撤下旧提示，重新试算。 */
  async function reopen(attempt: string) {
    assertCurrent();
    const pending = pendingCash(membershipId);
    if (
      pending?.receipt.kind !== 'settlement' ||
      pending.receipt.attempt !== attempt
    )
      throw new ApiError(409, '待核对结算已变化，请刷新', null);
    await leasesControllerPrepareCheckoutBills(
      pending.receipt.leaseId,
      options(),
    );
    assertCurrent();
    if (localStorage.getItem(pending.key) !== pending.raw)
      throw new ApiError(409, '结算已变化，请重新核对', null);
    localStorage.removeItem(pending.key);
  }
  return { collect, settle, reconcile, reopen };
}
