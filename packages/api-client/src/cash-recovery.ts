import {
  bookingsControllerList,
  bookingsControllerCreate,
} from './generated/bookings/bookings';
import type {
  RecordLeasePaymentDto,
  TransferLeaseDto,
  CreateBookingDto,
  SettleCheckoutDto,
} from './generated/models';
import { leasePaymentsControllerRecordLeasePayment } from './generated/lease-payments/lease-payments';
import { disbursementsControllerList } from './generated/disbursements/disbursements';
import {
  paymentsControllerList,
  paymentsControllerListRefunds,
} from './generated/payments/payments';
import {
  leasesControllerGetById,
  leaseTransferControllerTransfer,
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
  /** null 表示按账期分摊。保留原单号字段，兼容旧版待核对交易。 */
  statementId: string | null;
  additionalStatementIds?: string[];
};
type Settlement = {
  kind: 'settlement';
  leaseId: string;
  amount: number;
  attempt: string;
};
type Reservation = {
  kind: 'booking';
  roomId: string;
  requestId: string;
  amount: number;
  method: CreateBookingDto['depositMethod'];
};
type Transfer = Omit<Settlement, 'kind'> & {
  kind: 'transfer';
  firstAmount: number;
  handoverDate: string;
  targetRoomId: string;
};
export type Posting = {
  operation:
    | '付款'
    | '追回'
    | '原款退款'
    | '退付'
    | '追缴'
    | '临时收费'
    | '冲正付款'
    | '冲正收款';
  targetId: string;
  amount: number;
  method?: Collection['method'];
};
type Posted = Posting & { kind: 'posting'; requestId: string };
type Receipt = Posted | Collection | Settlement | Reservation | Transfer;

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
      (receipt.kind === 'posting'
        ? typeof receipt.targetId !== 'string' ||
          typeof receipt.requestId !== 'string'
        : receipt.kind === 'booking'
          ? typeof receipt.roomId !== 'string'
          : typeof receipt.leaseId !== 'string') ||
      !Number.isFinite(receipt.amount)
    )
      continue;
    if (
      ['posting', 'collection', 'settlement', 'booking', 'transfer'].includes(
        receipt.kind,
      )
    )
      return { key, raw, receipt };
  }
}

/** 交易只在所属公寓发起和核对。只有原收款意图可重放，结算必须重新试算。 */
export function cashOperations(
  membershipId: string,
  options: (receipt?: string) => RequestInit,
  assertCurrent: () => void,
) {
  /** 仅保存原始分摊顺序和收款参数，不读取后续改动的表单。 */
  function collect(input: Omit<Collection, 'kind'>) {
    const { leaseId, requestId, amount, method, statementId } = input;
    const additionalStatementIds = input.additionalStatementIds;
    const receipt: Collection = {
      kind: 'collection',
      leaseId,
      requestId,
      amount,
      method,
      statementId,
      additionalStatementIds,
    };
    return leasePaymentsControllerRecordLeasePayment(
      leaseId,
      {
        requestId,
        amount,
        method,
        statementIds:
          statementId === null
            ? undefined
            : [statementId, ...(additionalStatementIds ?? [])],
      },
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
  function book(input: CreateBookingDto) {
    const receipt: Reservation = {
      kind: 'booking',
      requestId: input.requestId,
      roomId: input.roomId,
      amount: input.depositAmount,
      method: input.depositMethod,
    };
    return bookingsControllerCreate(input, options(JSON.stringify(receipt)));
  }
  /** 合并收退包含新房首期，原房结算单仅记原房差额。 */
  function transfer(
    leaseId: string,
    input: TransferLeaseDto & { expectedNetAmount: number },
    firstAmount: number,
  ) {
    const receipt: Transfer = {
      kind: 'transfer',
      leaseId,
      targetRoomId: input.targetRoomId,
      firstAmount,
      handoverDate: input.handoverDate,
      amount: input.expectedNetAmount,
      attempt: crypto.randomUUID(),
    };
    return leaseTransferControllerTransfer(
      leaseId,
      input,
      options(JSON.stringify(receipt)),
    );
  }
  /** 只在同一单据、方向、金额和方式下复用原请求号。冲正以原流水为唯一目标。 */
  function posting(input: Posting) {
    const prev = pendingCash(membershipId)?.receipt;
    const requestId =
      prev?.kind === 'posting' &&
      prev.operation === input.operation &&
      prev.targetId === input.targetId &&
      prev.amount === input.amount &&
      prev.method === input.method
        ? prev.requestId
        : crypto.randomUUID();
    const receipt: Posted = { kind: 'posting', requestId, ...input };
    return { requestId, request: options(JSON.stringify(receipt)) };
  }
  /** 退款独立于实收流水，付款和收款分别按请求号验证原始金额。 */
  async function checkPosting({
    operation,
    targetId,
    requestId,
    amount,
    method,
  }: Posted) {
    if (operation === '冲正付款') {
      const { data } = await disbursementsControllerList(
        { disbursementId: targetId },
        options(),
      );
      return data.items.some((d) => d.id === targetId && !!d.reversedAt);
    }
    if (operation === '冲正收款') {
      const { data } = await paymentsControllerList(
        { paymentId: targetId },
        options(),
      );
      return data.items.some((d) => d.id === targetId && !!d.reversedAt);
    }
    if (operation === '付款' || operation === '追回') {
      const { data } = await disbursementsControllerList(
        { requestId },
        options(),
      );
      return data.items.some(
        (d) =>
          d.expenseId === targetId &&
          d.requestId === requestId &&
          d.method === method &&
          d.amount === (operation === '追回' ? -amount : amount),
      );
    }
    if (operation === '原款退款') {
      const { data } = await paymentsControllerListRefunds(targetId, options());
      return data.some(
        (d) =>
          d.requestId === requestId &&
          d.amount === amount &&
          d.method === method,
      );
    }
    const { data } = await paymentsControllerList({ requestId }, options());
    return data.items.some(
      (d) =>
        d.requestId === requestId &&
        d.method === method &&
        d.amount === (operation === '退付' ? -amount : amount),
    );
  }
  /** 查询失败、会话变化或交易不符均保留原凭据。查不到流水不能推断收款失败。 */
  async function reconcile() {
    assertCurrent();
    const pending = pendingCash(membershipId);
    if (!pending) throw new ApiError(409, '待核对交易已变化，请刷新', null);
    const { key, raw, receipt } = pending;
    const { amount } = receipt;
    let matched = false;
    if (receipt.kind === 'posting') matched = await checkPosting(receipt);
    else if (receipt.kind === 'collection') {
      const { data } = await paymentsControllerList(
        { requestId: receipt.requestId },
        options(),
      );
      matched = data.items.some(
        (row) =>
          row.requestId === receipt.requestId &&
          row.leaseId === receipt.leaseId &&
          row.amount === amount &&
          row.method === receipt.method,
      );
    } else if (receipt.kind === 'booking') {
      const { data } = await bookingsControllerList(
        { requestId: receipt.requestId },
        options(),
      );
      matched = data.items.some(
        (b) =>
          b.roomId === receipt.roomId &&
          b.depositAmount === amount &&
          b.depositMethod === receipt.method,
      );
    } else if (receipt.kind === 'transfer') {
      const { data } = await leasesControllerGetById(
        receipt.leaseId,
        options(),
      );
      if (data && data.transferSuccessorId) {
        const next = await leasesControllerGetById(
          data.transferSuccessorId,
          options(),
        );
        const checkouts = await checkoutsControllerList(
          { leaseId: receipt.leaseId, status: 'SETTLED' },
          options(),
        );
        matched =
          checkouts.data.items.some(
            (row) =>
              row.leaseId === receipt.leaseId &&
              row.settlement &&
              Math.round(row.settlement.settlementNetAmount * 100) +
                Math.round(receipt.firstAmount * 100) ===
                Math.round(amount * 100),
          ) &&
          !!next.data &&
          next.data.startDate.slice(0, 10) === receipt.handoverDate &&
          next.data.roomId === receipt.targetRoomId &&
          next.data.transferFromLeaseId === receipt.leaseId;
      }
    } else {
      const { data } = await checkoutsControllerList(
        { leaseId: receipt.leaseId, status: 'SETTLED' },
        options(),
      );
      matched = data.items.some(
        (row) =>
          row.leaseId === receipt.leaseId &&
          row.settlement?.settlementNetAmount === amount,
      );
    }
    assertCurrent();
    if (localStorage.getItem(key) !== raw)
      throw new ApiError(409, '待核对交易已变化，请刷新', null);
    if (matched) localStorage.removeItem(key);
    return { matched, receipt };
  }
  /** 原换房计划仍有效，或退房补账通过时，才撤下提示并重新试算。 */
  async function reopen(attempt: string) {
    assertCurrent();
    const pending = pendingCash(membershipId);
    if (
      (pending?.receipt.kind !== 'settlement' &&
        pending?.receipt.kind !== 'transfer') ||
      pending.receipt.attempt !== attempt
    )
      throw new ApiError(409, '待核对结算已变化，请刷新', null);
    if (pending.receipt.kind === 'transfer') {
      const { data } = await leasesControllerGetById(
        pending.receipt.leaseId,
        options(),
      );
      if (
        !data ||
        !data.occupiesRoom ||
        data.transferSuccessorId ||
        data.plannedTransferRoomId !== pending.receipt.targetRoomId
      )
        throw new ApiError(409, '换房状态已变化，请核对原租约', null);
    } else
      await leasesControllerPrepareCheckoutBills(
        pending.receipt.leaseId,
        options(),
      );
    assertCurrent();
    if (localStorage.getItem(pending.key) !== pending.raw)
      throw new ApiError(409, '结算已变化，请重新核对', null);
    localStorage.removeItem(pending.key);
  }
  return { posting, book, transfer, collect, settle, reconcile, reopen };
}
