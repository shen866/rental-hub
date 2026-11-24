import type { Lease } from '../../leases/entities/lease.entity';
import { BadRequestException } from '@nestjs/common';
import { startOfDay } from '../../../common/utils/date.util';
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

/** 原约及后续固定期承诺取最晚到期日，改状态或缩短展示日期不能免除原约责任。 */
export function terminationLiabilityEndDate(
  lease: Pick<Lease, 'endDate' | 'originalEndDate' | 'signedEndDate'>,
) {
  const dates = [
    lease.endDate,
    lease.originalEndDate,
    lease.signedEndDate,
  ].filter((date): date is Date => date != null);
  if (!dates.length) return null;
  return dates.reduce((latest, date) =>
    startOfDay(date).isAfter(startOfDay(latest), 'day') ? date : latest,
  );
}

/** 按约定期限判断提前解约；自动续约后仍可核对历史退租日期 */
export function isEarlyTermination(
  leaseEndDate: Date | null,
  terminateDate: Date,
): boolean {
  return (
    leaseEndDate !== null &&
    startOfDay(terminateDate).isBefore(startOfDay(leaseEndDate), 'day')
  );
}

/** 提前退租必须选择发起方式（决定违约金/赔偿口径），非提前退租不限制 */
export function assertEarlyTerminationReason(
  isEarly: boolean,
  terminationReason?: TerminationReason | null,
): void {
  if (isEarly && !terminationReason) {
    throw new BadRequestException('提前退租请选择退租发起方式');
  }
}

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
    outstandingAmount: addMoney(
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
