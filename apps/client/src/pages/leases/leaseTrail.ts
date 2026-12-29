import type { LeasePanel } from './leasePanels';

/** 已办理的入住和合同任务不留在返回路径中。 */
export function nextLeaseTrail(
  current: LeasePanel[],
  next: LeasePanel,
): LeasePanel[] {
  const previous = current.at(-1);
  if (next === 'home') return [];
  if (next === 'handover' && previous === 'transfer')
    return [...current.slice(0, -1), next];
  if (next === 'history' && previous === 'moveIn')
    return [...current.slice(0, -1), next];
  if (next === 'contract' && (previous === 'renew' || previous === 'amend'))
    return [next];
  const index = current.indexOf(next);
  return index < 0 ? [...current, next] : current.slice(0, index + 1);
}
