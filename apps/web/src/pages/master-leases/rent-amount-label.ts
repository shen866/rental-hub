import type { MasterLease } from '@rental-hub/api-client';

export const rentAmountLabels = {
  MONTHLY: '每月租金',
  QUARTERLY: '每季租金',
  YEARLY: '每年租金',
} satisfies Record<MasterLease['rentCycle'], string>;
