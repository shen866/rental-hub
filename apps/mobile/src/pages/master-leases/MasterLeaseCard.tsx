import type { MasterLease } from '@rental-hub/api-client';
import EntityCard from '../../components/EntityCard';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { masterLeaseStatusLabels } from '../../lib/labels';

/** 展示拿房合同的期限、状态和付款信息。 */
export default function MasterLeaseCard({
  lease,
  onClick,
}: {
  lease: MasterLease;
  onClick: () => void;
}) {
  return (
    <EntityCard
      title={`${lease.apartment?.name ?? '公寓'} · ${lease.landlord?.name ?? '房东'}`}
      subtitle={`${formatDate(lease.startDate)} 至 ${formatDate(lease.endDate)}`}
      status={
        <StatusTag
          status={lease.status}
          label={masterLeaseStatusLabels[lease.status] ?? lease.status}
        />
      }
      ariaLabel={`查看拿房合同 ${lease.apartment?.name ?? ''} ${lease.landlord?.name ?? ''}`}
      onClick={onClick}
    >
      <div className="entity-metrics">
        <div className="metric">
          <span className="metric-label">每期租金</span>
          <strong className="metric-value">
            {formatMoney(lease.rentAmount)}
          </strong>
        </div>
        <div className="metric">
          <span className="metric-label">付款日</span>
          <strong className="metric-value">每月 {lease.paymentDay} 日</strong>
        </div>
        <div className="metric">
          <span className="metric-label">押金</span>
          <strong className="metric-value">
            {formatMoney(lease.depositAmount)}
          </strong>
        </div>
      </div>
    </EntityCard>
  );
}
