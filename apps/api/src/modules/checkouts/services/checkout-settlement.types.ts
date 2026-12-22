import type { MergedCheckoutBill } from '../entities/settlement.entity';
import type { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import type { ReceivableDraft } from '../../bills/entities/receivable.types';
import type { Lease } from '../../leases/entities/lease.entity';
import type { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import type { Checkout } from '../../inspections/entities/checkout.entity';

/** 退租上下文：锁定后的租约、退租日与已生成的验收单 */
export type TerminationContext = {
  lease: Lease;
  terminateDate: Date;
  isEarly: boolean;
  checkout: Checkout;
};

/** 一次性结算输入及换房使用的押金结转标记。 */
export type LeaseSettlementInput = TerminateLeaseDto & {
  expectedNetAmount?: number;
  canRefund?: boolean;
  canCollect?: boolean;
  transferRoomDeposit?: number;
  depositOffsetAmount?: number;
  moveOutOn?: string;
  signForCollection?: () => Promise<string>;
};

/** 退租结算账单的租金与水电条目：原周期账单保持不变，差额与尾期水电在此轧差 */
export type SettlementItemsResult = {
  rentItems: Array<Partial<ReceivableDraft>>;
  utilityItems: Array<Partial<ReceivableDraft>>;
  /** 租金调整净额（正=补收、负=多退） */
  rentAdjustmentAmount: number;
  utilityAmount: number;
  rentSettlementMode: RentSettlementMode;
  dailyRent: number | null;
  dailyRentStartDate: Date | null;
  dailyRentDays: number;
};

/** 押金退出结果：结算账单负项与应退押金合计 */
export type DepositSettlementResult = {
  items: Array<Partial<ReceivableDraft>>;
  refundedAmount: number;
};

/** 提前退租的违约责任金额 */
export type PenaltyAmounts = {
  tenantPenaltyAmount: number;
  landlordCompensationAmount: number;
};

/** 结算编排的中间结果：租金/水电/押金条目、结算账单 id 与未收余额 */
export type CollectedSettlement = {
  rentResult: SettlementItemsResult;
  depositResult: DepositSettlementResult;
  settlementBillIds: string[];
  mergedBills: MergedCheckoutBill[];
  settlementNetAmount: number;
  unpaidPeriodicAmount: number;
};
