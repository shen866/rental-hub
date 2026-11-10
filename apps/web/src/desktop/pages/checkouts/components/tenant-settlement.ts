import type { SettleCheckoutDto } from '@rental-hub/api-client';

export interface SettleFormValues {
  rentSettlementMode?: SettleCheckoutDto['rentSettlementMode'];
  dailyRent?: number;
  dailyRentStartDate?: string;
  finalWaterReading?: number;
  finalPowerReading?: number;
  damageDeduction?: number;
  inspectionNote?: string;
  paymentAmount?: number;
  paymentMethod?: SettleCheckoutDto['paymentMethod'];
  refundMethod?: SettleCheckoutDto['refundMethod'];
}

export function toSettlementDto(values: SettleFormValues): SettleCheckoutDto {
  return {
    rentSettlementMode: values.rentSettlementMode ?? 'MONTHLY',
    ...(values.rentSettlementMode === 'DAILY'
      ? {
          dailyRent: values.dailyRent,
          dailyRentStartDate: values.dailyRentStartDate,
        }
      : {}),
    ...(values.finalWaterReading != null
      ? { finalWaterReading: values.finalWaterReading }
      : {}),
    ...(values.finalPowerReading != null
      ? { finalPowerReading: values.finalPowerReading }
      : {}),
    ...(values.damageDeduction != null
      ? { damageDeduction: values.damageDeduction }
      : {}),
    ...(values.inspectionNote ? { inspectionNote: values.inspectionNote } : {}),
    ...(values.paymentAmount != null
      ? { paymentAmount: values.paymentAmount }
      : {}),
    ...(values.paymentMethod ? { paymentMethod: values.paymentMethod } : {}),
    ...(values.refundMethod ? { refundMethod: values.refundMethod } : {}),
  };
}
