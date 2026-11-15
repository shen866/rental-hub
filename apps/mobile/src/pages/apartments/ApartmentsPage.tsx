import PageHeader from '../../components/PageHeader';
import ModuleNav from '../../components/ModuleNav';
import useCardList from '../../hooks/useCardList';
import CardListLoader from '../../components/CardListLoader';
import { Button, SearchBar, Tabs } from 'antd-mobile';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  apartmentsControllerList,
  getApartmentsControllerListQueryKey,
} from '@rental-hub/api-client';
import type { ApartmentsControllerListStatus } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import ApartmentCard from './ApartmentCard';
import ApartmentCreatePopup from './ApartmentCreatePopup';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

const statusTabs = [
  { key: 'OPERATING', title: '经营中' },
  { key: 'PREPARING', title: '筹备中' },
  { key: 'PENDING', title: '待处理' },
  { key: 'CLOSED', title: '已结束承包' },
];
const oldStatusAliases: Record<string, string> = {
  DRAFT: 'PREPARING',
  DELIVERED: 'OPERATING',
  EXPIRED: 'PENDING',
  TERMINATED: 'CLOSED',
};
const PAGE_SIZE = 20;

/** 按经营状态展示公寓，并提供名称和地址搜索。 */
export default function ApartmentsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'apartment:view');
  const canManage = hasPermission(user, 'apartment:manage');
  const [params, setParams] = useSearchParams();
  const rawStatus = params.get('status') ?? 'OPERATING';
  const initialStatus = oldStatusAliases[rawStatus] ?? rawStatus;
  const [status, setStatus] = useState(
    statusTabs.some((tab) => tab.key === initialStatus)
      ? initialStatus
      : 'OPERATING',
  );
  useEffect(() => {
    const statusAlias = oldStatusAliases[rawStatus];
    if (statusAlias) {
      setStatus(statusAlias);
      setParams({ status: statusAlias }, { replace: true });
    }
  }, [rawStatus, setParams]);
  const [keyword, setKeyword] = useState('');
  const [creating, setCreating] = useState(false);
  const filters = {
    status: status as ApartmentsControllerListStatus,
    keyword: keyword || undefined,
    pageSize: PAGE_SIZE,
  };
  const query = useCardList(
    apartmentsControllerList,
    getApartmentsControllerListQueryKey,
    filters,
    { query: { enabled: canView } },
  );
  const items = query.data?.data.items ?? [];

  const changeStatus = (key: string) => {
    setStatus(key);
    setParams(key === 'OPERATING' ? {} : { status: key }, { replace: true });
  };

  return (
    <div className="page">
      <PageHeader title="房源" />
      <ModuleNav module="property" />
      <div className="page-title">
        <strong>公寓与房间</strong>
        {canManage && (
          <Button
            size="small"
            color="primary"
            onClick={() => setCreating(true)}
          >
            新建公寓
          </Button>
        )}
      </div>
      {!canView ? (
        <p className="empty-hint">当前账号没有查看公寓的权限。</p>
      ) : (
        <>
          <div className="filter-panel">
            <SearchBar
              className="mobile-search"
              placeholder="搜索公寓名称或地址"
              value={keyword}
              onChange={(value) => {
                setKeyword(value);
              }}
              onClear={() => {
                setKeyword('');
              }}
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
            error={query.isFetchNextPageError ? null : query.error}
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
          {items.length > 0 && <CardListLoader query={query} />}
        </>
      )}
      <ApartmentCreatePopup
        visible={creating}
        onClose={() => setCreating(false)}
        onSaved={() => {
          setStatus('PREPARING');
          setParams({ status: 'PREPARING' }, { replace: true });
        }}
      />
    </div>
  );
}
