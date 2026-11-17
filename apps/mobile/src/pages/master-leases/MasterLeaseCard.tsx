import type { MasterLease } from '@rental-hub/api-client';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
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
      entityType="masterLease"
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
      <EntityMetrics
        items={[
          { label: '每期租金', value: formatMoney(lease.rentAmount) },
          { label: '付款日', value: `每月 ${lease.paymentDay} 日` },
          { label: '押金', value: formatMoney(lease.depositAmount) },
        ]}
      />
    </EntityCard>
  );
}
