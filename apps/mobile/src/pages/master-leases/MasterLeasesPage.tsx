import ModuleNav from '../../components/ModuleNav';
import useCardList from '../../hooks/useCardList';
import CardListLoader from '../../components/CardListLoader';
import { masterLeaseStatusLabels } from '../../lib/labels';
import { Tabs } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useLandlordsControllerList,
  useMasterLeasesControllerExpiring,
  masterLeasesControllerList,
  getMasterLeasesControllerListQueryKey,
  type MasterLeasesControllerListStatus,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import PageHeader from '../../components/PageHeader';
import { formatDate, formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import EntityPicker from '../../components/EntityPicker';
import MasterLeaseCreateAction from './MasterLeaseCreateAction';

const PAGE_SIZE = 20;
const statusTabs = [
  { key: 'ALL', label: '全部' },
  { key: 'ACTIVE', label: '生效中' },
  { key: 'EXPIRED', label: '已到期' },
  { key: 'TERMINATED', label: '已终止' },
];
/** 拿房合同列表及未来到期/已到期看板。 */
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
  const expiring = useMasterLeasesControllerExpiring({
    query: { enabled: canView },
  });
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
  const total = list.data?.data.total ?? 0;
  const apartmentOptions = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));
  const landlordOptions = (landlords.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));
  const expiringSoon = expiring.data?.data.expiringSoon ?? [];
  const expired = expiring.data?.data.expired ?? [];

  const createAction = canManage && canViewApartments && canViewLandlords && (
    <MasterLeaseCreateAction
      options={apartmentOptions}
      loading={apartments.isLoading}
      error={apartments.error}
      onRetry={() => void apartments.refetch()}
      onSuccess={async () => {
        if (canView) await Promise.all([list.refetch(), expiring.refetch()]);
      }}
    />
  );
  const contractHeading = (
    <div className="page-title">
      <strong>拿房合同</strong>
      {createAction}
    </div>
  );

  if (!canView) {
    return (
      <div className="page">
        <PageHeader title="房源" />
        <ModuleNav module="property" />
        {contractHeading}
        <Section title="拿房合同">
          <p className="empty-hint">
            {canManage && canViewApartments && canViewLandlords
              ? '当前账号可录入拿房合同，但没有查看已有合同的权限。'
              : canManage
                ? '录入拿房合同还需要公寓查看和房东查看权限。'
                : '当前账号没有查看拿房合同的权限。'}
          </p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader title="房源" />
      <ModuleNav module="property" />
      {contractHeading}
      <Section title="到期看板">
        <AsyncContent
          loading={expiring.isLoading}
          error={expiring.error}
          empty={!expiringSoon.length && !expired.length}
          onRetry={() => void expiring.refetch()}
        >
          <div className="record-list">
            {expiringSoon.map((lease) => (
              <EntityCard
                key={lease.id}
                title={`${lease.apartment?.name ?? '公寓'} · ${lease.landlord?.name ?? '房东'}`}
                subtitle={`合同将于 ${formatDate(lease.endDate)} 到期`}
                status={<StatusTag status="ACTIVE" label="30 天内到期" />}
                ariaLabel={`查看即将到期合同 ${lease.apartment?.name ?? ''}`}
                onClick={() => void navigate(`/master-leases/${lease.id}`)}
              >
                <div className="record-row-description">
                  每期租金 {formatMoney(lease.rentAmount)} · 到期日{' '}
                  {formatDate(lease.endDate)}
                </div>
              </EntityCard>
            ))}
            {expired.map((lease) => (
              <EntityCard
                key={lease.id}
                title={`${lease.apartment?.name ?? '公寓'} · ${lease.landlord?.name ?? '房东'}`}
                subtitle={`合同已于 ${formatDate(lease.endDate)} 到期，公寓仍被合同占用`}
                status={<StatusTag status="EXPIRED" label="已到期" />}
                ariaLabel={`查看已到期合同 ${lease.apartment?.name ?? ''}`}
                onClick={() => void navigate(`/master-leases/${lease.id}`)}
              >
                <div className="record-row-description">
                  请办理续租或退房后释放公寓。
                </div>
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
      </Section>

      <Section
        title="合同列表"
        extra={<span className="metric-label">共 {total} 份</span>}
      >
        <div className="filter-panel">
          <div className="filter-controls">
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
                onChange={(value) => {
                  setApartmentId(value);
                }}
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
                onChange={(value) => {
                  setLandlordId(value);
                }}
              />
            )}
          </div>
          <Tabs
            className="mobile-tabs"
            activeKey={status}
            onChange={(value) => {
              setStatus(value);
            }}
          >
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
          <div className="record-list">
            {items.map((lease) => (
              <EntityCard
                key={lease.id}
                title={`${lease.apartment?.name ?? '公寓'} · ${lease.landlord?.name ?? '房东'}`}
                subtitle={`${formatDate(lease.startDate)} 至 ${formatDate(lease.endDate)}`}
                status={
                  <StatusTag
                    status={lease.status}
                    label={
                      masterLeaseStatusLabels[lease.status] ?? lease.status
                    }
                  />
                }
                ariaLabel={`查看拿房合同 ${lease.apartment?.name ?? ''} ${lease.landlord?.name ?? ''}`}
                onClick={() => void navigate(`/master-leases/${lease.id}`)}
              >
                <div className="entity-metrics">
                  <div className="metric">
                    <span className="metric-label">每期租金</span>
                    <strong className="metric-value">
                      {formatMoney(lease.rentAmount)}
                    </strong>
                  </div>
                  <div className="metric">
                    <span className="metric-label">付款日</span>
                    <strong className="metric-value">
                      每月 {lease.paymentDay} 日
                    </strong>
                  </div>
                  <div className="metric">
                    <span className="metric-label">押金</span>
                    <strong className="metric-value">
                      {formatMoney(lease.depositAmount)}
                    </strong>
                  </div>
                </div>
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
        {total > 0 && <CardListLoader query={list} />}
      </Section>
    </div>
  );
}
