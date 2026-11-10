import type { SettleCheckoutDto } from '@rental-hub/api-client';

export type SettlementDraft = {
  rentSettlementMode: SettleCheckoutDto['rentSettlementMode'];
  dailyRent?: number | null;
  dailyRentStartDate?: string;
  finalWaterReading?: number | null;
  finalPowerReading?: number | null;
  damageDeduction?: number | null;
  inspectionNote: string;
  paymentAmount?: number | null;
  paymentMethod: SettleCheckoutDto['paymentMethod'];
  refundMethod: SettleCheckoutDto['refundMethod'];
};

export function toSettlementDto(draft: SettlementDraft): SettleCheckoutDto {
  return {
    rentSettlementMode: draft.rentSettlementMode,
    dailyRent:
      draft.rentSettlementMode === 'DAILY'
        ? (draft.dailyRent ?? undefined)
        : undefined,
    dailyRentStartDate:
      draft.rentSettlementMode === 'DAILY'
        ? draft.dailyRentStartDate || undefined
        : undefined,
    finalWaterReading: draft.finalWaterReading ?? undefined,
    finalPowerReading: draft.finalPowerReading ?? undefined,
    damageDeduction: draft.damageDeduction ?? undefined,
    inspectionNote: draft.inspectionNote.trim() || undefined,
    paymentAmount: draft.paymentAmount ?? undefined,
    paymentMethod: draft.paymentMethod ?? undefined,
    refundMethod: draft.refundMethod ?? undefined,
  };
}
