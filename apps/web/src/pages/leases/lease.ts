import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { businessToday } from '../../lib/format';

/** 原约和后续固定期的最晚承诺日，用于退租责任预览。 */
export function leaseLiabilityEndDate(lease: {
  endDate?: string | null;
  originalEndDate?: string | null;
  signedEndDate?: string | null;
}) {
  return [lease.endDate, lease.originalEndDate, lease.signedEndDate]
    .filter((date): date is string => date != null)
    .map((date) => date.slice(0, 10))
    .sort()
    .at(-1);
}

/** 约定退租日当天起可办理现场结算，按业务时区判断。 */
export function isCheckoutSettlementDue(terminateDate?: string) {
  return !!terminateDate && terminateDate.slice(0, 10) <= businessToday();
}

/** 已纳管且仍能办理续约、退租或换房的租约。 */
export function canChangeLease(
  lease: Pick<LeaseDetailResponseDto, 'status' | 'importHandover'>,
) {
  return (
    lease.importHandover?.managementStatus !== 'STAGED' &&
    ['ACTIVE', 'PENDING_CHECKOUT', 'RENEWING'].includes(lease.status)
  );
}
