import { RentCycle } from '../leases/entities/lease.entity';

/** 付款周期取值：中文标签与枚举值都接受（与签约表单口径一致） */
export const IMPORT_RENT_CYCLES: Record<string, RentCycle> = {
  月付: RentCycle.MONTHLY,
  季付: RentCycle.QUARTERLY,
  年付: RentCycle.YEARLY,
  MONTHLY: RentCycle.MONTHLY,
  QUARTERLY: RentCycle.QUARTERLY,
  YEARLY: RentCycle.YEARLY,
};
