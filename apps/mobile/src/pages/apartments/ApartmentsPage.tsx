import { SearchBar, Tabs } from 'antd-mobile';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApartmentsControllerList } from '@rental-hub/api-client';
import type { ApartmentsControllerListStatus } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import ApartmentCard from './ApartmentCard';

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
          className="mobile-search"
          placeholder="搜索公寓名称或地址"
          value={keyword}
          onChange={setKeyword}
          onClear={() => setKeyword('')}
        />
        <Tabs
          className="mobile-tabs"
          activeKey={status}
          onChange={changeStatus}
        >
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
