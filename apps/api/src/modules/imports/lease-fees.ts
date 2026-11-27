import { z } from 'zod';
import { LeaseFeeCategory } from '../leases/entities/lease-fee.entity';

export const FEE_FIELDS = [
  ['managementFee', LeaseFeeCategory.MANAGEMENT, '管理费'],
  ['networkFee', LeaseFeeCategory.NETWORK, '网费'],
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
