import { receivableName } from '@rental-hub/api-client';
import type { Bill } from '@rental-hub/api-client';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import { billStatusLabels } from '../../lib/labels';

/** 在租约和房间详情中显示同款账单卡片。 */
export default function LeaseBillCard({
  bill,
  onClick,
}: {
  bill: Bill;
  onClick: () => void;
}) {
  return (
    <EntityCard
      entityType="bill"
      title={receivableName(bill)}
      subtitle={`截止 ${formatDate(bill.dueDate)}`}
      status={
        <StatusTag status={bill.status} label={billStatusLabels[bill.status]} />
      }
      ariaLabel={`查看账单 ${receivableName(bill)}`}
      opensDialog
      onClick={onClick}
    >
      <EntityMetrics
        items={[{ label: '账单金额', value: formatMoney(bill.totalAmount) }]}
      />
    </EntityCard>
  );
}
