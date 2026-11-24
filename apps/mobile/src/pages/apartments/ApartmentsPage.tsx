import ActionButton from '../../components/ActionButton';
import { AddOutline } from 'antd-mobile-icons';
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
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import { SearchBar } from '../../components/FieldControls';
import ModuleHeader from '../../components/ModuleHeader';
import StatusFilter from '../../components/StatusFilter';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';
import ApartmentCard from './ApartmentCard';
import ApartmentCreatePopup from './ApartmentCreatePopup';
import styles from './apartments-page.module.css';

const statusOptions = [
  { value: 'ALL', label: '全部' },
  { value: 'OPERATING', label: '经营中' },
  { value: 'PREPARING', label: '筹备中' },
  { value: 'PENDING', label: '待处理' },
  { value: 'CLOSED', label: '已结束' },
] satisfies { value: ApartmentsControllerListStatus | 'ALL'; label: string }[];
type ApartmentStatusFilter = (typeof statusOptions)[number]['value'];
const oldStatusAliases: Record<string, ApartmentStatusFilter> = {
  DRAFT: 'PREPARING',
  DELIVERED: 'OPERATING',
  EXPIRED: 'PENDING',
  TERMINATED: 'CLOSED',
};
const PAGE_SIZE = 20;
const MASTER_LEASES_PAGE_SIZE = 1000;

/** 统一展示公寓，并按经营阶段、名称或地址筛选。 */
export default function ApartmentsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canView = hasPermission(user, 'apartment:view');
  const canManage = hasPermission(user, 'apartment:manage');
  const canViewMasterLeases = hasPermission(user, 'master_lease:view');
  const [params, setParams] = useSearchParams();
  const rawStatus = params.get('status') ?? 'ALL';
  const status =
    oldStatusAliases[rawStatus] ??
    statusOptions.find(({ value }) => value === rawStatus)?.value ??
    'ALL';
  const [keyword, setKeyword] = useState('');
  const [creating, setCreating] = useState(false);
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
  const items = list.data?.data.items ?? [];
  const masterLeases = useMasterLeasesControllerList(
    { pageSize: MASTER_LEASES_PAGE_SIZE },
    { query: { enabled: canView && canViewMasterLeases } },
  );
  const findMasterLease = (apartment: Apartment) => {
    const leases = masterLeases.data?.data.items ?? [];
    return (
      leases.find((lease) => lease.id === apartment.currentMasterLeaseId) ??
      leases.find((lease) => lease.apartmentId === apartment.id) ??
      null
    );
  };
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
  const changeStatus = (next: ApartmentStatusFilter) => {
    setParams(next === 'ALL' ? {} : { status: next }, { replace: true });
  };

  return (
    <div className={`${layoutStyles.page} ${styles.propertyPage}`}>
      <ModuleHeader
        module="property"
        right={
          canManage && (
            <ActionButton
              icon={<AddOutline />}
              size="small"
              color="primary"
              onClick={() => setCreating(true)}
            >
              新建公寓
            </ActionButton>
          )
        }
      />
      {canView ? (
        <>
          <div className={layoutStyles.listFilters}>
            <SearchBar
              className={layoutStyles.listSearch}
              placeholder="搜索公寓名称或地址"
              value={keyword}
              onChange={setKeyword}
            />
            <StatusFilter
              options={statusOptions.map((option) => ({
                ...option,
                label: `${option.label} ${statusCounts.get(option.value) ?? 0}`,
              }))}
              value={status}
              onChange={changeStatus}
            />
          </div>
          <AsyncContent
            loading={list.isLoading}
            error={list.isFetchNextPageError ? null : list.error}
            empty={!items.length}
            emptyDescription="当前筛选条件下没有公寓。"
            onRetry={() => void list.refetch()}
          >
            <section className={layoutStyles.entityList} aria-label="公寓列表">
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
            </section>
          </AsyncContent>
          <CardListLoader query={list} />
        </>
      ) : (
        <p className={layoutStyles.emptyHint}>当前账号没有查看公寓的权限。</p>
      )}
      {canManage && (
        <ApartmentCreatePopup
          visible={creating}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setKeyword('');
            changeStatus('PREPARING');
            void queryClient.invalidateQueries({
              queryKey: getApartmentsControllerListQueryKey(),
            });
          }}
        />
      )}
    </div>
  );
}
