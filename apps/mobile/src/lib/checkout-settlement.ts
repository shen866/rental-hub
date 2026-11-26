import type {
  SettleCheckoutDto,
  SettleCheckoutDtoPaymentMethod,
  SettleCheckoutDtoRefundMethod,
  SettleCheckoutDtoRentSettlementMode,
} from '@rental-hub/api-client';

export type SettlementDirection = 'COLLECT' | 'REFUND' | 'NONE';

export interface CheckoutSettlementFormValues {
  extraFees?: { name: string; amount: string; note?: string }[];
  returnedKeyCount?: string;
  keyRefundAmount?: string;
  rentSettlementMode?: SettleCheckoutDtoRentSettlementMode[];
  dailyRent?: string;
  dailyRentStartDate?: string;
  finalWaterReading?: string;
  finalPowerReading?: string;
  damageDeduction?: string;
  inspectionNote?: string;
  settlementDirection?: SettlementDirection[];
  paymentAmount?: string;
  paymentMethod?: SettleCheckoutDtoPaymentMethod[];
  refundMethod?: SettleCheckoutDtoRefundMethod[];
}

interface SettlementInitialValues {
  damageDeduction?: number | null;
  finalWaterReading?: number | null;
  finalPowerReading?: number | null;
  inspectionNote?: string | null;
}

function toInputNumber(value?: number | null) {
  return value == null ? '' : String(value);
}

function toOptionalNumber(value?: string) {
  return value?.trim() ? Number(value) : undefined;
}

/** 创建退租与换房共用的结算表单初值，保留验收单已录入的事实。 */
export function createCheckoutSettlementInitialValues(
  values?: SettlementInitialValues,
): CheckoutSettlementFormValues {
  return {
    rentSettlementMode: ['MONTHLY'],
    settlementDirection: [],
    paymentMethod: ['BANK_TRANSFER'],
    refundMethod: ['BANK_TRANSFER'],
    damageDeduction: String(values?.damageDeduction ?? 0),
    finalWaterReading: toInputNumber(values?.finalWaterReading),
    finalPowerReading: toInputNumber(values?.finalPowerReading),
    inspectionNote: values?.inspectionNote ?? '',
  };
}

/** 提取现场验收事实，空输入由保存草稿或结算动作决定如何提交。 */
export function toCheckoutInspection(values: CheckoutSettlementFormValues) {
  return {
    finalWaterReading: toOptionalNumber(values.finalWaterReading),
    finalPowerReading: toOptionalNumber(values.finalPowerReading),
    damageDeduction: toOptionalNumber(values.damageDeduction),
    inspectionNote: values.inspectionNote?.trim() || undefined,
  };
}

/** 将移动端字符串字段转换为结算 DTO，并排除当前租金模式及收付方向不适用的字段。 */
export function toCheckoutSettlementDto(
  values: CheckoutSettlementFormValues,
): SettleCheckoutDto {
  const inspection = toCheckoutInspection(values);
  const daily = values.rentSettlementMode?.[0] === 'DAILY';
  const collect = values.settlementDirection?.[0] === 'COLLECT';
  return {
    extraFees: values.extraFees?.map((fee) => ({
      name: fee.name.trim(),
      amount: Number(fee.amount),
      note: fee.note?.trim(),
    })),
    returnedKeyCount: toOptionalNumber(values.returnedKeyCount),
    keyRefundAmount: toOptionalNumber(values.keyRefundAmount),
    rentSettlementMode: daily ? 'DAILY' : 'MONTHLY',
    ...(daily
      ? {
          dailyRent: toOptionalNumber(values.dailyRent),
          dailyRentStartDate: values.dailyRentStartDate || undefined,
        }
      : {}),
    finalWaterReading: inspection.finalWaterReading ?? null,
    finalPowerReading: inspection.finalPowerReading ?? null,
    damageDeduction: inspection.damageDeduction ?? null,
    inspectionNote: inspection.inspectionNote ?? null,
    ...(collect
      ? {
          paymentAmount: toOptionalNumber(values.paymentAmount),
          paymentMethod: values.paymentMethod?.[0],
        }
      : {}),
    refundMethod: values.refundMethod?.[0],
  };
}
