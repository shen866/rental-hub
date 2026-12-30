import { addMoney } from '../../../common/utils/money.util';
import {
  BillCategory,
  type ReceivableDraft,
} from '../../bills/entities/receivable.types';
import { TerminateLeaseResultDto } from '../dto/terminate-lease-result.dto';
import { TerminationReason } from '../../../shared/termination-reason.enum';
import type { Settlement } from '../entities/settlement.entity';
import type {
  CollectedSettlement,
  LeaseSettlementInput,
  PenaltyAmounts,
  TerminationContext,
} from './checkout-settlement.types';

/** 提前退租违约金/赔偿：租客单方罚押金等额，房东单方赔押金等额 */
export function resolvePenaltyAmounts(input: {
  depositAmount: number;
  isEarly: boolean;
  terminationReason?: TerminationReason | null;
}): PenaltyAmounts {
  return {
    tenantPenaltyAmount:
      input.isEarly && input.terminationReason === TerminationReason.TENANT
        ? input.depositAmount
        : 0,
    landlordCompensationAmount:
      input.isEarly && input.terminationReason === TerminationReason.LANDLORD
        ? input.depositAmount
        : 0,
  };
}

/** 结算账单轧差净额：正=租客补收，负=退付租客 */
export function settlementNetAmountOf(
  items: Array<Partial<ReceivableDraft>>,
): number {
  return addMoney(...items.map((item) => item.amount ?? 0));
}

/** 退租结算接口出参：汇总上下文、快照与金额口径 */
export function buildTerminationResult(input: {
  context: TerminationContext;
  dto: LeaseSettlementInput;
  amounts: PenaltyAmounts;
  collected: CollectedSettlement;
  settlement: Settlement;
}): TerminateLeaseResultDto {
  const { context, dto, amounts, collected, settlement } = input;
  const { rentResult } = collected;
  return {
    leaseId: context.lease.id,
    checkoutId: context.checkout.id,
    settlementId: settlement.id,
    settlementBillIds: collected.settlementBillIds,
    settlementNetAmount: collected.settlementNetAmount,
    isEarly: context.isEarly,
    terminationReason: dto.terminationReason ?? null,
    tenantPenaltyAmount: amounts.tenantPenaltyAmount,
    landlordCompensationAmount: amounts.landlordCompensationAmount,
    rentSettlementMode: rentResult.rentSettlementMode,
    dailyRent: rentResult.dailyRent,
    dailyRentStartDate: rentResult.dailyRentStartDate,
    dailyRentDays: rentResult.dailyRentDays,
    rentAdjustmentAmount: rentResult.rentAdjustmentAmount,
    utilityAmount: rentResult.utilityAmount,
    damageAmount: dto.damageDeduction ?? 0,
    depositReturnedAmount: collected.depositResult.refundedAmount,
    unpaidPeriodicAmount: collected.unpaidPeriodicAmount,
    outstandingAmount: collected.mergedBills.length
      ? 0
      : addMoney(
          collected.unpaidPeriodicAmount,
          Math.max(0, collected.settlementNetAmount),
        ),
  };
}

/** 定损/违约金/赔偿一次性列项（保留业务依据），在结算账单轧差中完成扣减 */
export function buildLiabilityItems(input: {
  terminateDate: Date;
  damageDeduction: number;
  tenantPenaltyAmount: number;
  landlordCompensationAmount: number;
}): Array<Partial<ReceivableDraft>> {
  const items: Array<Partial<ReceivableDraft>> = [];
  if (input.damageDeduction > 0) {
    items.push({
      category: BillCategory.OTHER,
      name: '损坏扣款（验收定损）',
      amount: input.damageDeduction,
      periodStart: input.terminateDate,
      periodEnd: input.terminateDate,
    });
  }
  if (input.tenantPenaltyAmount > 0) {
    items.push({
      category: BillCategory.OTHER,
      name: '提前退租违约金（租客单方，房租押金等额）',
      amount: input.tenantPenaltyAmount,
      periodStart: input.terminateDate,
      periodEnd: input.terminateDate,
    });
  }
  if (input.landlordCompensationAmount > 0) {
    items.push({
      category: BillCategory.OTHER,
      name: '提前退租赔偿（房东单方，房租押金等额）',
      amount: -input.landlordCompensationAmount,
      periodStart: input.terminateDate,
      periodEnd: input.terminateDate,
    });
  }
  return items;
}
