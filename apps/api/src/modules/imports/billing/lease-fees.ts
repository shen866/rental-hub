import { standardFeeRates } from './apartment-lease-defaults';
import type { ImportBatchRow } from '../types/history-row.type';
import { mulMoney } from '../../../common/utils/money.util';
import { CYCLE_MONTHS } from '../../leases/entities/lease.entity';
import { IMPORT_RENT_CYCLES } from './rent-cycle';
import {
  IMPORT_COLUMNS,
  legacyLeaseColumns,
} from '../sheets/lease-import-columns';
import { z } from 'zod';
import { LeaseFeeCategory } from '../../leases/entities/lease-fee.entity';

export const FEE_FIELDS = [
  ['managementFee', LeaseFeeCategory.MANAGEMENT, '管理费'],
  ['sanitationFee', LeaseFeeCategory.SANITATION, '卫生费'],
] as const;

const feeList = z.array(
  z.object({
    name: z.string().trim().min(1).max(100),
    amount: z.number().finite().min(0).max(99999999),
    type: z.nativeEnum(LeaseFeeCategory).nullable().optional(),
  }),
);

export function readAdditionalFees(value: string) {
  try {
    const result = feeList.safeParse(JSON.parse(value));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

const reservedHeaders = new Set(
  [...IMPORT_COLUMNS, ...legacyLeaseColumns]
    .map((col) => col.header)
    .concat(['押金', '钥匙押金']),
);
export function monthlyFeeHeader(name: string) {
  return reservedHeaders.has(name) ||
    name.startsWith('月费：') ||
    name.startsWith('*') ||
    /（应[收付]时）$/.test(name)
    ? '月费：' + name
    : name;
}
export const monthlyFeesSchema = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(100),
      amount: z.number().finite().nonnegative(),
    }),
  )
  .refine(
    (fees) => new Set(fees.map((fee) => fee.name)).size === fees.length,
    '费用名称不能重复',
  );
export function cycleMonths(cycle?: string) {
  return CYCLE_MONTHS[IMPORT_RENT_CYCLES[cycle ?? '月付']] ?? 1;
}

/** 月价在落租约前折算为每期金额。旧台账已记录每期金额，可直接沿用。 */
export function standardFeesForCycle(row: ImportBatchRow, months: number) {
  const terms = { ...row };
  for (const { monthly, periodic } of standardFeeRates)
    if (row[monthly] != null) terms[periodic] = mulMoney(row[monthly], months);
  return terms;
}
