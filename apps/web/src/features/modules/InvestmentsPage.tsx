import { useInvestmentsControllerList } from '@rental-hub/api-client';
import { ListState, Metric } from '../../components/UI';
import { money } from '../../lib/format';
import ModuleLayout from './ModuleLayout';

export default function InvestmentsPage() {
  const query = useInvestmentsControllerList({ pageSize: 100 });
  const items = query.data?.data.items ?? [];
  return (
    <ModuleLayout title="投资测算" eyebrow="INVESTMENT">
      <div className="investment-intro">
        <span>拿房前，先算清回报</span>
        <p>整合租金差、装修投入、空置率与资金成本，比较不同经营方案。</p>
      </div>
      <section className="investment-list">
        <ListState
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
          empty={!items.length}
        />
        {items.map((item, index) => (
          <div className="investment-card" key={item.id}>
            <span className="task-index">
              {String(index + 1).padStart(2, '0')}
            </span>
            <h3>{item.name}</h3>
            <div>
              <Metric label="承包年限" value={`${item.holdingYears} 年`} />
              <Metric label="房间数量" value={`${item.roomCount} 间`} />
              <Metric label="平均出租率" value={`${item.occupancy}%`} />
            </div>
            <footer>
              前期投入{' '}
              {money(
                item.deposit +
                  item.transferFee +
                  item.renovationCost +
                  item.otherCost,
              )}
            </footer>
          </div>
        ))}
      </section>
    </ModuleLayout>
  );
}
