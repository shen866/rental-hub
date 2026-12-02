import { AddOutline } from 'antd-mobile-icons';
import { SearchBar, Button, InfiniteScroll } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  apartmentsControllerList,
  getApartmentsControllerListQueryKey,
  useMasterLeasesControllerList,
  type ApartmentsControllerListStatus,
  type Apartment,
} from '@rental-hub/api-client';
import PickerField from '../../components/PickerField';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import ModuleHeader from '../../layout/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import { hasPermission } from '../../lib/permissions';
import ApartmentCard from './ApartmentCard';
import ApartmentCreatePopup from './ApartmentCreatePopup';
import fieldStyles from '../../styles/fields.module.css';
import cardListStyles from '../../styles/card-list.module.css';
import layoutStyles from '../../styles/layout.module.css';

const statusOptions = [
  { value: 'ALL', label: '全部' },
  { value: 'OPERATING', label: '经营中' },
  { value: 'PREPARING', label: '筹备中' },
  { value: 'PENDING', label: '待处理' },
  { value: 'CLOSED', label: '已结束' },
] satisfies { value: ApartmentsControllerListStatus | 'ALL'; label: string }[];
type ApartmentStatusFilter = (typeof statusOptions)[number]['value'];
const PAGE_SIZE = 20;
const MASTER_LEASES_PAGE_SIZE = 1000;

/** 统一展示公寓，并按经营阶段、名称或地址筛选。 */
export default function ApartmentsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const desktop = useDesktopLayout();
  const [params, setParams] = useSearchParams();

  const [keyword, setKeyword] = useState('');
  const [creating, setCreating] = useState(false);

  const canView = hasPermission(user, 'apartment:view');
  const canViewMasterLeases = hasPermission(user, 'master_lease:view');
  const rawStatus = params.get('status') ?? 'ALL';
  const status =
    statusOptions.find(({ value }) => value === rawStatus)?.value ?? 'ALL';

  const list = useCardList(
    apartmentsControllerList,
    getApartmentsControllerListQueryKey,
    {
      status: status === 'ALL' ? undefined : status,
      keyword: keyword.trim() || undefined,
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: canView } },
  );
  const masterLeases = useMasterLeasesControllerList(
    { pageSize: MASTER_LEASES_PAGE_SIZE },
    { query: { enabled: canView && canViewMasterLeases } },
  );
  const statusCounts = useListStatusCounts(
    statusOptions.map((option) => option.value),
    (value) => ({
      status: value === 'ALL' ? undefined : value,
      keyword: keyword.trim() || undefined,
    }),
    apartmentsControllerList,
    getApartmentsControllerListQueryKey,
    canView,
  );

  const canManage = hasPermission(user, 'apartment:manage');
  const items = list.data?.data.items ?? [];

  const findMasterLease = (apartment: Apartment) => {
    const leases = masterLeases.data?.data.items ?? [];
    return (
      leases.find((lease) => lease.id === apartment.currentMasterLeaseId) ??
      leases.find((lease) => lease.apartmentId === apartment.id) ??
      null
    );
  };
  const changeStatus = (next: ApartmentStatusFilter) => {
    setParams(next === 'ALL' ? {} : { status: next }, { replace: true });
  };
  const handleApartmentCreated = () => {
    setKeyword('');
    changeStatus('PREPARING');
    void queryClient.invalidateQueries({
      queryKey: getApartmentsControllerListQueryKey(),
    });
  };

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="property"
        right={
          canView && list.data && <small>{list.data.data.total} 处公寓</small>
        }
      />
      {!canView && (
        <p className={layoutStyles.emptyHint}>当前账号没有查看公寓的权限。</p>
      )}
      {canView && (
        <div className={layoutStyles.listFilters}>
          <SearchBar
            className={`${fieldStyles.fieldSearch} ${layoutStyles.listSearch}`}
            placeholder="搜索公寓名称或地址"
            value={keyword}
            onChange={setKeyword}
          />
          <PickerField
            title="筛选状态"
            triggerVariant="text"
            options={statusOptions.map((option) => ({
              ...option,
              label: `${option.label} ${statusCounts.get(option.value) ?? 0}`,
            }))}
            value={[status]}
            onChange={([next]) => changeStatus(next)}
          />
        </div>
      )}
      <section
        aria-label="公寓列表"
        className={`${layoutStyles.entityList} ${cardListStyles.list}`}
      >
        {canManage && (
          <div className={cardListStyles.create}>
            <Button
              size={desktop ? 'small' : 'middle'}
              shape={desktop ? 'default' : 'rounded'}
              color="primary"
              onClick={() => setCreating(true)}
            >
              <AddOutline aria-hidden="true" /> 新增公寓
            </Button>
          </div>
        )}
        {canView && (
          <AsyncContent
            loading={list.isLoading}
            error={list.isFetchNextPageError ? null : list.error}
            empty={!items.length}
            emptyDescription="当前筛选条件下没有公寓。"
            onRetry={() => void list.refetch()}
          >
            {items.map((apartment) => (
              <ApartmentCard
                key={apartment.id}
                apartment={apartment}
                masterLease={
                  masterLeases.isSuccess
                    ? findMasterLease(apartment)
                    : undefined
                }
                onClick={() => void navigate(`/apartments/${apartment.id}`)}
              />
            ))}
          </AsyncContent>
        )}
      </section>
      {canView && !!list.data?.data.items.length && (
        <InfiniteScroll
          key={list.listKey}
          hasMore={list.hasNextPage}
          loadMore={list.loadMore}
        />
      )}
      {canManage && (
        <ApartmentCreatePopup
          visible={creating}
          onClose={() => setCreating(false)}
          onSaved={handleApartmentCreated}
        />
      )}
    </div>
  );
}
