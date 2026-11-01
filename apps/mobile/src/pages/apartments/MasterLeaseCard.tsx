import { useMasterLeasesControllerList } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';

/** 公寓拿房合同摘要，优先展示当前合同。 */
export default function MasterLeaseCard({
  apartmentId,
}: {
  apartmentId: string;
}) {
  const query = useMasterLeasesControllerList({ apartmentId, pageSize: 20 });
  const contracts = query.data?.data.items ?? [];
  const current =
    contracts.find((item) => item.status === 'ACTIVE') ?? contracts[0];
  return (
    <Section
      title="公寓合同信息"
      extra={
        current && (
          <StatusTag
            status={current.status}
            label={
              current.status === 'ACTIVE'
                ? '履约中'
                : current.status === 'DRAFT'
                  ? '已签约'
                  : '已终止'
            }
          />
        )
      }
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!current}
        onRetry={() => void query.refetch()}
      >
        {current && (
          <DescriptionList
            items={[
              { label: '房东', value: current.landlord?.name ?? '—' },
              {
                label: '拿房租金',
                value: `${formatMoney(current.rentAmount)} / 期`,
              },
              { label: '合同开始', value: formatDate(current.startDate) },
              { label: '合同结束', value: formatDate(current.endDate) },
              { label: '付款日', value: `每月 ${current.paymentDay} 日` },
              { label: '拿房押金', value: formatMoney(current.depositAmount) },
            ]}
          />
        )}
      </AsyncContent>
    </Section>
  );
}
