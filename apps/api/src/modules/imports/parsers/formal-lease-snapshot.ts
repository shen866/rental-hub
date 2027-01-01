import { z } from 'zod';
import { TerminationReason } from '../../../shared/termination-reason.enum';
import { isNetworkFee } from '../../leases/entities/network-fee';

const charge = z.object({
  name: z.string().trim().min(1).max(50),
  monthlyAmount: z.number().positive().max(9999999999.99).multipleOf(0.01),
  startDate: z.iso.date(),
  stopDate: z.iso.date().nullable(),
  prepaidThrough: z.iso.date().nullable(),
  nextMonth: z.number().int().nonnegative(),
  note: z.string().max(500).nullable().optional(),
});
const charges = z.array(charge).superRefine((rows, ctx) => {
  const last = new Map<string, string | null>();
  for (const row of [...rows].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  )) {
    if (row.stopDate && row.stopDate < row.startDate) continue;
    const name = isNetworkFee(row.name) ? '网费' : row.name;
    if (last.has(name) && (last.get(name) ?? '9999-12-31') >= row.startDate)
      ctx.addIssue({ code: 'custom', message: '同名月费的有效期重叠' });
    last.set(name, row.stopDate);
  }
});
const checkout = z.object({
  terminateDate: z.iso.date(),
  terminationReason: z.nativeEnum(TerminationReason).nullish(),
  inspection: z
    .object({
      finalWaterReading: z.number().nonnegative().optional(),
      finalPowerReading: z.number().nonnegative().optional(),
      damageDeduction: z.number().nonnegative().optional(),
      inspectionNote: z.string().max(2000).optional(),
    })
    .optional(),
});

function readSnapshot<T>(schema: z.ZodType<T>, value: string) {
  try {
    return schema.safeParse(JSON.parse(value)).data;
  } catch {
    return undefined;
  }
}
export const readServiceAgreements = (value: string) =>
  readSnapshot(charges, value);
export const readCheckoutPlan = (value: string) =>
  readSnapshot(checkout, value);

const transfer = z
  .object({
    targetRoomNo: z.string().trim().min(1).max(100),
    handoverDate: z.iso.date(),
    planNote: z.string().max(500).nullish(),
    initialWaterReading: z.number().nonnegative().multipleOf(0.01).nullish(),
    initialPowerReading: z.number().nonnegative().multipleOf(0.01).nullish(),
  })
  .strict();
export const readTransferPlan = (value: string) =>
  readSnapshot(transfer, value);
