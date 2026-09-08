import { LeaseStatus } from '@rental-hub/api-client';
import type {
  ImportHandoverItemDto,
  ImportHandoverStateDto,
} from '@rental-hub/api-client';

export type HandoverMissingKey =
  | 'term'
  | 'occupancy'
  | 'rent'
  | 'water'
  | 'power'
  | 'deposit'
  | 'bills'
  | 'publish';

export const HANDOVER_MISSING_LABELS: Record<HandoverMissingKey, string> = {
  term: '期限待核实',
  occupancy: '居住情况待核实',
  rent: '租金待接管',
  water: '水费待接管',
  power: '电费待接管',
  deposit: '押金待核实',
  bills: '账单待核实',
  publish: '待发布到经营域',
};

/** 接管检查的欠缺项清单：从 importHandover 的已知标志与空边界推导，确认规则在服务端。 */
export function handoverMissingItems(
  handover: ImportHandoverStateDto,
  unverifiedBillCount = 0,
): HandoverMissingKey[] {
  const items: HandoverMissingKey[] = [];
  if (handover.occupancy === '待核实') items.push('occupancy');
  if (handover.occupancy === '已退租') {
    if (unverifiedBillCount > 0) items.push('bills');
    if (!items.length && handover.managementStatus !== 'MANAGED')
      items.push('publish');
    return items;
  }
  if (handover.termType === '待核实') items.push('term');
  if (!handover.rentFrom) items.push('rent');
  if (
    !handover.waterBillingMode ||
    (handover.waterBillingMode === 'METERED' && !handover.waterReadingId)
  )
    items.push('water');
  if (
    !handover.powerBillingMode ||
    (handover.powerBillingMode === 'METERED' && !handover.powerReadingId)
  )
    items.push('power');
  if (!handover.depositKnown || !handover.keyDepositKnown)
    items.push('deposit');
  if (unverifiedBillCount > 0) items.push('bills');
  if (!items.length && handover.managementStatus !== 'MANAGED')
    items.push('publish');
  return items;
}

/** 在住租约存在未完成的接管项；已退租归档只关注待核实账单。 */
export function isHandoverPending(lease: {
  importHandover?: ImportHandoverStateDto | null;
  status: LeaseStatus;
}): boolean {
  const handover = lease.importHandover;
  if (!handover) return false;
  if (lease.status === LeaseStatus.RENEWED) return false;
  return handoverMissingItems(handover).length > 0;
}

/** 在住租约接管检查全部就绪（无欠缺项）。 */
export function isHandoverReady(item: ImportHandoverItemDto): boolean {
  const handover = item.lease.importHandover;
  if (!handover) return false;
  return handover.managementStatus === 'MANAGED';
}
