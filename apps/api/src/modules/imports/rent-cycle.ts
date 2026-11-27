import { RentCycle } from '../leases/entities/lease.entity';

export const rentCycleLabels = {
  [RentCycle.MONTHLY]: '月付',
  [RentCycle.QUARTERLY]: '季付',
  [RentCycle.YEARLY]: '年付',
};

/** 付款周期取值：中文标签与枚举值都接受（与签约表单口径一致） */
export const IMPORT_RENT_CYCLES: Record<string, RentCycle> = Object.fromEntries(
  Object.values(RentCycle).flatMap((cycle) => [
    [rentCycleLabels[cycle], cycle],
    [cycle, cycle],
  ]),
);
