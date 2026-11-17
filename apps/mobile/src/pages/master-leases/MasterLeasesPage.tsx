import ModuleHeader from '../../components/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import CardListLoader from '../../components/CardListLoader';
import { Tabs } from '../../components/FieldControls';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useLandlordsControllerList,
  masterLeasesControllerList,
  getMasterLeasesControllerListQueryKey,
  type MasterLeasesControllerListStatus,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import EntityPicker from '../../components/EntityPicker';
import MasterLeaseCard from './MasterLeaseCard';
import MasterLeaseCreateAction from './MasterLeaseCreateAction';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 20;
const statusTabs = [
  { key: 'ALL', label: '全部' },
  { key: 'ACTIVE', label: '生效中' },
  { key: 'EXPIRED', label: '已到期' },
  { key: 'TERMINATED', label: '已终止' },
];
/** 按公寓、房东和状态筛选拿房合同。 */
export default function MasterLeasesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'master_lease:view');
  const canManage = hasPermission(user, 'master_lease:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const canViewLandlords = hasPermission(user, 'landlord:view');
  const [status, setStatus] = useState('ALL');
  const [apartmentId, setApartmentId] = useState<string[]>([]);
  const [landlordId, setLandlordId] = useState<string[]>([]);
  const list = useCardList(
    masterLeasesControllerList,
    getMasterLeasesControllerListQueryKey,
    {
      ...(status === 'ALL'
        ? {}
        : { status: status as MasterLeasesControllerListStatus }),
      apartmentId: apartmentId[0],
      landlordId: landlordId[0],
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: canView } },
  );
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canViewApartments && (canView || canManage) } },
  );
  const landlords = useLandlordsControllerList(
    { pageSize: 1000 },
    { query: { enabled: canViewLandlords && (canView || canManage) } },
  );
  const items = list.data?.data.items ?? [];
  const apartmentOptions = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));
  const landlordOptions = (landlords.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));

  const canCreate = canManage && canViewApartments && canViewLandlords;
  const createAction = canCreate && (
    <MasterLeaseCreateAction
      options={apartmentOptions}
      loading={apartments.isLoading}
      error={apartments.error}
      onRetry={() => void apartments.refetch()}
      onSuccess={async () => {
        if (canView) await list.refetch();
      }}
    />
  );

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="property" />
      {createAction && (
        <div className={layoutStyles.pageActions}>{createAction}</div>
      )}
      {!canView ? (
        <p className={layoutStyles.emptyHint}>
          {canCreate
            ? '当前账号可录入拿房合同，但没有查看已有合同的权限。'
            : canManage
              ? '录入拿房合同还需要公寓查看和房东查看权限。'
              : '当前账号没有查看拿房合同的权限。'}
        </p>
      ) : (
        <>
          <div className={layoutStyles.filterPanel}>
            {(canViewApartments || canViewLandlords) && (
              <div className={layoutStyles.filterControls}>
                {canViewApartments && (
                  <EntityPicker
                    title="公寓"
                    placeholder="全部公寓"
                    clearable
                    options={apartmentOptions}
                    loading={apartments.isLoading}
                    error={apartments.error}
                    onRetry={() => void apartments.refetch()}
                    value={apartmentId}
                    onChange={setApartmentId}
                  />
                )}
                {canViewLandlords && (
                  <EntityPicker
                    title="房东"
                    placeholder="全部房东"
                    clearable
                    options={landlordOptions}
                    loading={landlords.isLoading}
                    error={landlords.error}
                    onRetry={() => void landlords.refetch()}
                    value={landlordId}
                    onChange={setLandlordId}
                  />
                )}
              </div>
            )}
            <Tabs activeKey={status} onChange={setStatus}>
              {statusTabs.map((tab) => (
                <Tabs.Tab key={tab.key} title={tab.label} />
              ))}
            </Tabs>
          </div>
          <AsyncContent
            loading={list.isLoading}
            error={list.isFetchNextPageError ? null : list.error}
            empty={!items.length}
            onRetry={() => void list.refetch()}
          >
            <div className={layoutStyles.entityList}>
              {items.map((lease) => (
                <MasterLeaseCard
                  key={lease.id}
                  lease={lease}
                  onClick={() => void navigate(`/master-leases/${lease.id}`)}
                />
              ))}
            </div>
          </AsyncContent>
          {items.length > 0 && <CardListLoader query={list} />}
        </>
      )}
    </div>
  );
}
