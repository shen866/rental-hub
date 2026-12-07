import type { MasterLease } from '@rental-hub/api-client';
import {
  BillOutline,
  CalendarOutline,
  PayCircleOutline,
} from 'antd-mobile-icons';
import { formatDate, formatMoney } from '../../lib/format';
import { masterLeaseStatusLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import { rentAmountLabels } from '../master-leases/rent-amount-label';

/** 卡片底部的贯通合同信息带，集中呈现状态、期限与租金。 */
export default function ApartmentContractSummary({
  masterLease,
}: {
  masterLease?: MasterLease | null;
}) {
  if (masterLease === undefined) return null;
  if (!masterLease) {
    return (
      <footer className="flex items-center justify-center gap-1 py-2 px-4 [border-top:1px_solid_var(--line)] bg-page text-muted text-ui-caption">
        <BillOutline aria-hidden="true" />
        <span>尚未录入拿房合同</span>
      </footer>
    );
  }

  const status = masterLease.isTerminating
    ? '清退中'
    : (masterLeaseStatusLabels[masterLease.status] ?? masterLease.status);
  const statusKey = masterLease.isTerminating
    ? 'TERMINATING'
    : masterLease.status;
  return (
    <footer
      className="grid grid-cols-3 gap-3 py-2 px-4 [border-top:1px_solid_var(--line)] bg-page
        [@media(max-width:380px)]:gap-2 [@media(max-width:380px)]:px-4"
      aria-label="拿房合同摘要"
    >
      <div
        className="min-w-0 text-left [&>strong]:flex [&>strong]:items-center [&>strong]:justify-start [&>strong]:gap-1 [&>strong]:text-ui-meta
        [&>strong]:font-semibold [&>strong]:leading-ui-body [&>strong]:[overflow-wrap:anywhere]"
      >
        <span
          className="flex items-center justify-start gap-1 mb-1 meta-text [overflow-wrap:anywhere]
          [&_svg]:flex-none [&_svg]:text-primary [&_svg]:text-[13px]"
        >
          <BillOutline aria-hidden="true" /> 拿房合同
        </span>
        <strong
          className="[&_i]:w-1.5 [&_i]:h-1.5 [&_i]:flex-none [&_i]:rounded-[50%] [&_i]:[background:currentColor]"
          style={{ color: mobileStatusColor(statusKey) }}
        >
          <i />
          {status}
        </strong>
      </div>
      <div
        className="min-w-0 text-center [&>strong]:flex [&>strong]:items-center [&>strong]:justify-center [&>strong]:gap-1 [&>strong]:text-ui-meta
        [&>strong]:font-semibold [&>strong]:leading-ui-body [&>strong]:[overflow-wrap:anywhere]"
      >
        <span
          className="flex items-center justify-center gap-1 mb-1 meta-text [overflow-wrap:anywhere]
          [&_svg]:flex-none [&_svg]:text-primary [&_svg]:text-[13px]"
        >
          <CalendarOutline aria-hidden="true" /> 合同到期
        </span>
        <strong>{formatDate(masterLease.endDate)}</strong>
      </div>
      <div
        className="min-w-0 text-right [&>strong]:flex [&>strong]:items-center [&>strong]:justify-end [&>strong]:gap-1 [&>strong]:text-ui-meta
        [&>strong]:font-semibold [&>strong]:leading-ui-body [&>strong]:[overflow-wrap:anywhere]"
      >
        <span
          className="flex items-center justify-end gap-1 mb-1 meta-text [overflow-wrap:anywhere]
          [&_svg]:flex-none [&_svg]:text-primary [&_svg]:text-[13px]"
        >
          <PayCircleOutline aria-hidden="true" />{' '}
          {rentAmountLabels[masterLease.rentCycle]}
        </span>
        <strong>{formatMoney(masterLease.rentAmount)}</strong>
      </div>
    </footer>
  );
}
