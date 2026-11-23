import type { CheckoutExtraFeeDto } from '../dto/checkout-extra-fee.dto';
import type { ReceivableDraft } from '../../bills/entities/receivable.types';
import type { PaymentMethod } from '../../bills/entities/payment-method.enum';
import type { Lease } from '../../leases/entities/lease.entity';
import type { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import type { Checkout } from '../entities/checkout.entity';
import type { TerminationReason } from '../termination-reason.enum';

/** 退租上下文：锁定后的租约、退租日与已生成的验收单 */
export type TerminationContext = {
  lease: Lease;
  terminateDate: Date;
  isEarly: boolean;
  checkout: Checkout;
};

/**
 * 结算阶段输入：一次性退租 DTO（TerminateLeaseDto）与办理结算 DTO
 * （SettleCheckoutDto）的共有结算字段；terminationReason 由验收单落库值提供
 */
export type LeaseSettlementInput = {
  extraFees?: CheckoutExtraFeeDto[];
  returnedKeyCount?: number;
  keyRefundAmount?: number;
  rentSettlementMode?: RentSettlementMode;
  dailyRent?: number;
  dailyRentStartDate?: string;
  inspectionNote?: string;
  damageDeduction?: number;
  finalWaterReading?: number;
  finalPowerReading?: number;
  paymentAmount?: number;
  paymentMethod?: PaymentMethod;
  refundMethod?: PaymentMethod;
  deferDepositRefund?: boolean;
  terminationReason?: TerminationReason | null;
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
  settlementNetAmount: number;
  unpaidPeriodicAmount: number;
};
