import type { LeaseFeeInputDto } from '@rental-hub/api-client';

export type LeaseFeeFormValue = { name: string; amount: string };

/** 标出第一项不完整、重名或金额不符合租约契约的附加费。 */
export function validateLeaseFees(_: unknown, fees: LeaseFeeFormValue[] = []) {
  const names = new Set<string>();
  for (const [index, fee] of fees.entries()) {
    const name = fee.name.trim().toLowerCase();
    const item = `第 ${index + 1} 项附加费`;
    if (!name) return Promise.reject(new Error(`${item}请选择类型`));
    if (names.has(name)) return Promise.reject(new Error(`${item}类型重复`));
    names.add(name);
    const amount = Number(fee.amount);
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !/^\d+(?:\.\d{1,2})?$/.test(fee.amount)
    )
      return Promise.reject(new Error(`${item}金额须大于 0，最多两位小数`));
  }
  return Promise.resolve();
}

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
  cycle = 'MONTHLY',
): LeaseFeeFormValue[] {
  return fees.map((fee) => ({
    name: fee.name,
    amount: String(monthlyAmount(fee.amount, cycle)),
  }));
}

export function monthlyAmount(amount: number, cycle: string) {
  const months = cycle === 'QUARTERLY' ? 3 : cycle === 'YEARLY' ? 12 : 1;
  return Math.round((amount * 100) / months) / 100;
}
