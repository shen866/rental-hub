import { BadRequestException } from '@nestjs/common';
import { addMoney, roundMoney, subMoney } from './money.util';

/** 收款减免金额上限（元）——服务校验、DTO 约束与文档的唯一事实源 */
export const MAX_DISCOUNT_AMOUNT = 10;

/**
 * 校验收款金额与减免（应收侧通用，单账单与租约级分摊共用）：
 * 金额必须大于 0；减免在 0~MAX_DISCOUNT_AMOUNT 之间；实收+减免不超过剩余应收。
 */
export const assertPaymentWithinRemaining = (
  amount: number,
  discountAmount: number,
  remaining: number,
): void => {
  if (amount <= 0) throw new BadRequestException('收款金额必须大于 0');
  if (discountAmount < 0 || discountAmount > MAX_DISCOUNT_AMOUNT)
    throw new BadRequestException(
      `减免金额必须在 0~${MAX_DISCOUNT_AMOUNT} 元之间`,
    );
  if (addMoney(amount, discountAmount) > remaining)
    throw new BadRequestException(
      `收款金额加减免金额不能超过剩余应收 ¥${remaining.toFixed(2)}`,
    );
};

/** 待分摊对象（账单/应付等）与其剩余未结清金额 */
export type AllocationTarget = { id: string; remaining: number };

/** 一条分摊结果：落到某个对象上的实收金额与减免金额 */
export type Allocation = { targetId: string; amount: number; discount: number };

/**
 * 按给定顺序（通常为账期从旧到新）把一笔款项分摊到各未结清对象。
 * 规则：实收优先填满旧对象；减免在实收之后补同一对象的尾差，实收耗尽后再流向后续对象；
 * 剩余应收已为 0 的对象不参与分摊，其 id 进入 settledTargetIds 供调用方修正状态。
 */
export const allocateOldestFirst = (
  targets: AllocationTarget[],
  paymentAmount: number,
  discountAmount = 0,
): { allocations: Allocation[]; settledTargetIds: string[] } => {
  const allocations: Allocation[] = [];
  const settledTargetIds: string[] = [];
  let remainingPayment = paymentAmount;
  let remainingDiscount = discountAmount;
  for (const target of targets) {
    if (target.remaining <= 0) {
      settledTargetIds.push(target.id);
      continue;
    }
    if (remainingPayment <= 0 && remainingDiscount <= 0) continue;

    let applyAmount = 0;
    let applyDiscount = 0;
    if (remainingPayment > 0) {
      applyAmount = roundMoney(Math.min(remainingPayment, target.remaining));
      remainingPayment = subMoney(remainingPayment, applyAmount);
      const afterPayment = subMoney(target.remaining, applyAmount);
      if (remainingDiscount > 0 && afterPayment > 0) {
        applyDiscount = roundMoney(Math.min(remainingDiscount, afterPayment));
        remainingDiscount = subMoney(remainingDiscount, applyDiscount);
      }
    } else {
      applyDiscount = roundMoney(Math.min(remainingDiscount, target.remaining));
      remainingDiscount = subMoney(remainingDiscount, applyDiscount);
    }
    if (applyAmount > 0 || applyDiscount > 0) {
      allocations.push({
        targetId: target.id,
        amount: applyAmount,
        discount: applyDiscount,
      });
    }
  }
  return { allocations, settledTargetIds };
};

/** 状态回写判定的入参：保持不变的状态集合与结清/未结清两个落点 */
type SettlementStatusOptions<S> = {
  /** 终态/挂起状态（如已作废、待补数据），不随收付款变化 */
  frozenStatuses: readonly S[];
  totalAmount: number;
  paidAmount: number;
  paidStatus: S;
  unpaidStatus: S;
};

/**
 * 收付款后的状态回写判定：终态/挂起状态原样保持，
 * 否则按累计收付是否覆盖总额在 已结清/未结清 之间取值。
 */
export const resolveSettlementStatus = <S>(
  current: S,
  options: SettlementStatusOptions<S>,
): S =>
  options.frozenStatuses.includes(current)
    ? current
    : options.paidAmount >= options.totalAmount
      ? options.paidStatus
      : options.unpaidStatus;

/** 就地剔除操作人上的密码散列，避免敏感字段随接口下发 */
export const hidePasswordHash = (
  user?: { passwordHash?: string | null } | null,
): void => {
  if (user) delete user.passwordHash;
};
