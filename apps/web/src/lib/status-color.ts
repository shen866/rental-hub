import { statusTone } from '@rental-hub/api-client';

export function mobileStatusColor(
  status: string,
  fill: 'outline' | 'solid' = 'outline',
) {
  const tone = statusTone(status);
  return fill === 'solid'
    ? `var(--status-${tone}-solid)`
    : `var(--status-${tone})`;
}
