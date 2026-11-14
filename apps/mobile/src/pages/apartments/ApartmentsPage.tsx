import { Button, SearchBar, Tabs } from 'antd-mobile';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApartmentsControllerList } from '@rental-hub/api-client';
import type { ApartmentsControllerListStatus } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import ApartmentCard from './ApartmentCard';
import ApartmentCreatePopup from './ApartmentCreatePopup';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

const statusTabs = [
  { key: 'DELIVERED', title: '经营中' },
  { key: 'PENDING_DELIVERY', title: '筹备中' },
  { key: 'DELIVERY_OVERDUE', title: '交付逾期' },
  { key: 'DRAFT', title: '评估中' },
  { key: 'TERMINATED', title: '已终止' },
];
const PAGE_SIZE = 20;

/** 按经营状态展示公寓，并提供名称和地址搜索。 */
export default function ApartmentsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'apartment:view');
  const canManage = hasPermission(user, 'apartment:manage');
  const [params, setParams] = useSearchParams();
  const initialStatus = params.get('status') ?? 'DELIVERED';
  const [status, setStatus] = useState(
    statusTabs.some((tab) => tab.key === initialStatus)
      ? initialStatus
      : 'DELIVERED',
  );
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const query = useApartmentsControllerList(
    {
      status: status as ApartmentsControllerListStatus,
      keyword: keyword || undefined,
      page,
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: canView } },
  );
  const items = useMemo(() => query.data?.data.items ?? [], [query.data]);
  const total = query.data?.data.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const changeStatus = (key: string) => {
    setStatus(key);
    setPage(1);
    setParams(key === 'DELIVERED' ? {} : { status: key }, { replace: true });
  };

  return (
    <div className="page">
      {canManage && (
        <Button block color="primary" onClick={() => setCreating(true)}>
          新建公寓
        </Button>
      )}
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
                setPage(1);
              }}
              onClear={() => {
                setKeyword('');
                setPage(1);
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
          {total > 0 && (
            <div className="inline-actions popup-section">
              <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                上一页
              </Button>
              <span>
                {page} / {pageCount} 页，共 {total} 条
              </span>
              <Button
                disabled={page >= pageCount}
                onClick={() => setPage(page + 1)}
              >
                下一页
              </Button>
            </div>
          )}
        </>
      )}
      <ApartmentCreatePopup
        visible={creating}
        onClose={() => setCreating(false)}
        onSaved={() => {
          setStatus('DRAFT');
          setPage(1);
          setParams({ status: 'DRAFT' }, { replace: true });
        }}
      />
    </div>
  );
}
