import { Button, SearchBar } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useInvestmentsControllerList } from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import Pager from '../../components/Pager';
import { ListState, Metric } from '../../components/UI';
import { useServerPagination } from '../../hooks/useServerPagination';
import { useUrlParam } from '../../hooks/useUrlParam';
import { money } from '../../lib/format';
import ModuleLayout from './ModuleLayout';

/** 投资方案列表，保留新建、详情、编辑与比较入口。 */
export default function InvestmentsPage() {
  const navigate = useNavigate();
  const [keyword, setKeyword] = useUrlParam('keyword');
  const { page, pageSize, setPage, resetPage } = useServerPagination();
  const query = useInvestmentsControllerList({
    page,
    pageSize,
    keyword: keyword || undefined,
  });
  const items = query.data?.data.items ?? [];
  return (
    <ModuleLayout title="投资测算" eyebrow="INVESTMENT">
      <div className="investment-intro">
        <span>拿房前，先算清回报</span>
        <p>指标是方案测算结果，不替代实际经营台账。</p>
      </div>
      <Can permission={PERMISSIONS.investmentManage}>
        <Button
          block
          color="primary"
          onClick={() => void navigate('/investments/new')}
        >
          新建测算方案
        </Button>
      </Can>
      <SearchBar
        value={keyword}
        onChange={(value) => {
          setKeyword(value);
          resetPage();
        }}
        placeholder="搜索方案名称"
      />
      <section className="investment-list">
        <ListState
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
          empty={!items.length}
        />
        {items.map((item) => (
          <div className="investment-card" key={item.id}>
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
            <Button
              fill="none"
              onClick={() => void navigate(`/investments/${item.id}`)}
            >
              查看收益与现金流
            </Button>
          </div>
        ))}
      </section>
      <Pager
        page={page}
        pageSize={pageSize}
        total={query.data?.data.total ?? 0}
        onChange={setPage}
      />
    </ModuleLayout>
  );
}
