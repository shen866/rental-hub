import { useInvestmentsControllerList } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import { formatMoney } from '../../lib/format';

/** 展示投资测算方案的关键投入与收益假设。 */
export default function InvestmentPanel() {
  const query = useInvestmentsControllerList({ pageSize: 20 });
  const scenarios = query.data?.data.items ?? [];
  return (
    <Section
      title="投资测算"
      extra={<span className="metric-label">{scenarios.length} 个方案</span>}
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!scenarios.length}
        onRetry={() => void query.refetch()}
      >
        <div className="record-list">
          {scenarios.map((item) => (
            <div className="record-row" key={item.id}>
              <div className="record-row-main">
                <strong>{item.name}</strong>
                <span className="metric-label">
                  持有 {item.holdingYears} 年
                </span>
              </div>
              <DescriptionList
                items={[
                  {
                    label: '前期投入',
                    value: formatMoney(
                      item.transferFee +
                        item.renovationCost +
                        item.otherCost +
                        item.deposit,
                    ),
                  },
                  {
                    label: '预计满租月收入',
                    value: formatMoney(
                      item.roomCount * item.unitRent + item.otherIncome,
                    ),
                  },
                  { label: '平均出租率', value: `${item.occupancy}%` },
                  {
                    label: '年承包租金',
                    value: formatMoney(item.landlordRent),
                  },
                ]}
              />
            </div>
          ))}
        </div>
      </AsyncContent>
    </Section>
  );
}
