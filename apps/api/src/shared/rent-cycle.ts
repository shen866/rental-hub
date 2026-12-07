/** 付款周期 */
export enum RentCycle {
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  YEARLY = 'YEARLY',
}

/** 付款周期对应的月数（应收出账 / 应付出账 / 尾期折算共用） */
export const CYCLE_MONTHS: Record<RentCycle, number> = {
  [RentCycle.MONTHLY]: 1,
  [RentCycle.QUARTERLY]: 3,
  [RentCycle.YEARLY]: 12,
};
