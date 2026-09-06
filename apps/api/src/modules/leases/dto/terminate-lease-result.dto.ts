import { RentSettlementMode } from '../../bills/utils/rent-calculator';
import { TerminationReason } from '../../checkouts/termination-reason.enum';

/** 退租结果（lease.terminate）：轧差结算账单 + 编排产物 id */
export class TerminateLeaseResultDto {
  /** 已置为 TERMINATED 的租约 id */
  leaseId: string;

  /** 验收单 id（SETTLED） */
  checkoutId: string;

  /** 清算单 id（SETTLED 只读快照） */
  settlementId: string;

  /** 退租轧差结算账单 id；无任何结算条目时为 null */
  settlementBillId: string | null;

  /** 结算账单轧差净额：正数=租客补收，负数=退付租客 */
  settlementNetAmount: number;

  /** 是否提前退租（不等于违约，双方协商免违约金） */
  isEarly: boolean;

  /** 本次退租发起方式 */
  terminationReason: TerminationReason | null;

  /** 租客违约金（结算账单正项） */
  tenantPenaltyAmount: number;

  /** 房东违约赔偿（结算账单负项） */
  landlordCompensationAmount: number;

  /** 租金结算模式 */
  rentSettlementMode: RentSettlementMode;

  dailyRent: number | null;

  dailyRentStartDate: Date | null;

  dailyRentDays: number;

  /** 租金调整净额（正=补收、负=多退） */
  rentAdjustmentAmount: number;

  /** 尾期水电实算合计 */
  utilityAmount: number;

  /** 验收定损 */
  damageAmount: number;

  /** 应退押金（按已收押金全额，扣减体现在结算账单正项） */
  depositReturnedAmount: number;

  /** 周期账单未收余额（退租后保留待收，走正常收款流程） */
  unpaidPeriodicAmount: number;

  /** 退租后仍需收取合计 = 周期账单未收 + 结算账单正净额 */
  outstandingAmount: number;
}
