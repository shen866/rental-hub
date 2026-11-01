import { SearchBar, Tabs } from 'antd-mobile';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApartmentsControllerList } from '@rental-hub/api-client';
import type {
  Apartment,
  ApartmentsControllerListStatus,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import StatusTag from '../../components/StatusTag';
import { apartmentStatusLabels } from '../../lib/labels';
import { formatMoney } from '../../lib/format';

const statusTabs = [
  { key: 'DELIVERED', title: '经营中' },
  { key: 'PENDING_DELIVERY', title: '筹备中' },
  { key: 'DRAFT', title: '评估中' },
  { key: 'TERMINATED', title: '已终止' },
];

/** 按经营状态展示公寓，并提供名称和地址搜索。 */
export default function ApartmentsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const initialStatus = params.get('status') ?? 'DELIVERED';
  const [status, setStatus] = useState(
    statusTabs.some((tab) => tab.key === initialStatus)
      ? initialStatus
      : 'DELIVERED',
  );
  const [keyword, setKeyword] = useState('');
  const query = useApartmentsControllerList({
    status: status as ApartmentsControllerListStatus,
    keyword: keyword || undefined,
    pageSize: 100,
  });
  const items = useMemo(() => query.data?.data.items ?? [], [query.data]);

  const changeStatus = (key: string) => {
    setStatus(key);
    setParams(key === 'DELIVERED' ? {} : { status: key }, { replace: true });
  };

  return (
    <div className="page">
      <div className="filter-panel">
        <SearchBar
          placeholder="搜索公寓名称或地址"
          value={keyword}
          onChange={setKeyword}
          onClear={() => setKeyword('')}
        />
        <Tabs activeKey={status} onChange={changeStatus}>
          {statusTabs.map((tab) => (
            <Tabs.Tab key={tab.key} title={tab.title} />
          ))}
        </Tabs>
      </div>
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!items.length}
        onRetry={() => void query.refetch()}
      >
        <div>
          {items.map((apartment) => (
            <ApartmentCard
              key={apartment.id}
              apartment={apartment}
              onClick={() => void navigate(`/apartments/${apartment.id}`)}
            />
          ))}
        </div>
      </AsyncContent>
    </div>
  );
}

function ApartmentCard({
  apartment,
  onClick,
}: {
  apartment: Apartment;
  onClick: () => void;
}) {
  const rooms = apartment.rooms ?? [];
  const occupied = rooms.filter((room) => room.status === 'OCCUPIED').length;
  const vacant = rooms.filter((room) => room.status === 'VACANT').length;
  const targetRent = rooms.reduce(
    (sum, room) => sum + (room.targetRent ?? 0),
    0,
  );
  const active = apartment.status === 'DELIVERED';
  return (
    <EntityCard
      title={apartment.name}
      subtitle={apartment.address}
      status={
        <StatusTag
          status={apartment.status}
          label={apartmentStatusLabels[apartment.status]}
        />
      }
      onClick={onClick}
      ariaLabel={`查看公寓${apartment.name}`}
    >
      <div className="entity-metrics">
        <div className="metric">
          <span className="metric-label">房间总数</span>
          <strong className="metric-value">{rooms.length} 间</strong>
        </div>
        {active ? (
          <>
            <div className="metric">
              <span className="metric-label">已租 / 空置</span>
              <strong className="metric-value">
                {occupied} / {vacant}
              </strong>
            </div>
            <div className="metric">
              <span className="metric-label">当前状态</span>
              <strong className="metric-value">经营中</strong>
            </div>
          </>
        ) : (
          <>
            <div className="metric">
              <span className="metric-label">目标月租</span>
              <strong className="metric-value">
                {formatMoney(targetRent)}
              </strong>
            </div>
            <div className="metric">
              <span className="metric-label">楼层</span>
              <strong className="metric-value">
                {apartment.floors ?? '—'} 层
              </strong>
            </div>
          </>
        )}
      </div>
    </EntityCard>
  );
}
