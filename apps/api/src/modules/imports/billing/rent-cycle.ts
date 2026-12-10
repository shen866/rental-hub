import { RentCycle } from '../../leases/entities/lease.entity';

export const rentCycleLabels = {
  [RentCycle.MONTHLY]: '月付',
  [RentCycle.QUARTERLY]: '季付',
  [RentCycle.YEARLY]: '年付',
};

export const IMPORT_RENT_CYCLES: Record<string, RentCycle> = {
  月付: RentCycle.MONTHLY,
  MONTHLY: RentCycle.MONTHLY,
};
