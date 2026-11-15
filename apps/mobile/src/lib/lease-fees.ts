import type { LeaseFeeInputDto } from '@rental-hub/api-client';

export type LeaseFeeFormValue = { name: string; amount: string };

export function toLeaseFeeInputs(
  fees: LeaseFeeFormValue[] = [],
): LeaseFeeInputDto[] {
  return fees.map((fee) => ({
    name: fee.name.trim(),
    amount: Number(fee.amount),
  }));
}

export function toLeaseFeeFormValues(
  fees: LeaseFeeInputDto[],
): LeaseFeeFormValue[] {
  return fees.map((fee) => ({ name: fee.name, amount: String(fee.amount) }));
}
