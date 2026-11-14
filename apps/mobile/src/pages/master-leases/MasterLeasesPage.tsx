import { Button, Selector, Tabs } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useLandlordsControllerList,
  useMasterLeasesControllerExpiring,
  useMasterLeasesControllerList,
  type MasterLeasesControllerListStatus,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { usePageTitle } from '../../components/AppHeader';
import { formatDate, formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import MasterLeaseSignPopup from '../apartments/MasterLeaseSignPopup';

const PAGE_SIZE = 20;
const statusTabs = [
  { key: 'ALL', label: '全部' },
  { key: 'DRAFT', label: '草稿' },
  { key: 'ACTIVE', label: '生效中' },
  { key: 'EXPIRED', label: '已到期' },
  { key: 'TERMINATING', label: '清退中' },
  { key: 'RENEWED', label: '已续租' },
  { key: 'TERMINATED', label: '已终止' },
  { key: 'VOID', label: '已作废' },
];
const statusLabels: Record<string, string> = {
  DRAFT: '草稿',
  ACTIVE: '履约中',
  EXPIRED: '已到期',
  TERMINATING: '清退中',
  RENEWED: '已续租',
  TERMINATED: '已终止',
  VOID: '已作废',
};

/** 拿房合同列表及未来到期/已到期看板。 */
export default function MasterLeasesPage() {
  usePageTitle('拿房合同', '/');
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'master_lease:view');
  const canManage = hasPermission(user, 'master_lease:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const canViewLandlords = hasPermission(user, 'landlord:view');
  const [status, setStatus] = useState('ALL');
  const [apartmentId, setApartmentId] = useState<string[]>([]);
  const [landlordId, setLandlordId] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [signVisible, setSignVisible] = useState(false);
  const expiring = useMasterLeasesControllerExpiring({
    query: { enabled: canView },
  });
  const list = useMasterLeasesControllerList(
    {
      ...(status === 'ALL'
        ? {}
        : { status: status as MasterLeasesControllerListStatus }),
      apartmentId: apartmentId[0],
      landlordId: landlordId[0],
      page,
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: canView } },
  );
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canManage && canViewApartments } },
  );
  const landlords = useLandlordsControllerList(
    { pageSize: 1000 },
    { query: { enabled: canManage && canViewLandlords } },
  );
  const items = list.data?.data.items ?? [];
  const total = list.data?.data.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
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

  if (!canView) {
    return (
      <div className="page">
        <Section title="拿房合同">
          {canManage && canViewApartments && canViewLandlords ? (
            <>
              <p className="empty-hint">
                当前账号可签订拿房合同，但没有查看已有合同的权限。
              </p>
              <Selector
                className="mobile-selector"
                options={apartmentOptions}
                value={apartmentId}
                onChange={setApartmentId}
                showCheckMark={false}
              />
              <Button
                block
                color="primary"
                disabled={!apartmentId[0]}
                onClick={() => setSignVisible(true)}
              >
                签订拿房合同
              </Button>
              <MasterLeaseSignPopup
                apartmentId={apartmentId[0] ?? ''}
                visible={signVisible}
                onClose={() => setSignVisible(false)}
                onSuccess={() => Promise.resolve(setSignVisible(false))}
                canViewLandlords={canViewLandlords}
              />
            </>
          ) : (
            <p className="empty-hint">
              {canManage
                ? '签订拿房合同还需要公寓查看和房东查看权限。'
                : '当前账号没有查看拿房合同的权限。'}
            </p>
          )}
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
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
          {canViewApartments && apartmentOptions.length > 0 && (
            <Selector
              className="mobile-selector"
              options={apartmentOptions}
              value={apartmentId}
              onChange={(value) => {
                setApartmentId(value);
                setPage(1);
              }}
              showCheckMark={false}
            />
          )}
          {canViewLandlords && landlordOptions.length > 0 && (
            <Selector
              className="mobile-selector"
              options={landlordOptions}
              value={landlordId}
              onChange={(value) => {
                setLandlordId(value);
                setPage(1);
              }}
              showCheckMark={false}
            />
          )}
          <Tabs
            className="mobile-tabs"
            activeKey={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
          >
            {statusTabs.map((tab) => (
              <Tabs.Tab key={tab.key} title={tab.label} />
            ))}
          </Tabs>
        </div>
        <AsyncContent
          loading={list.isLoading}
          error={list.error}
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
                    label={statusLabels[lease.status] ?? lease.status}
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
        {total > 0 && (
          <div className="inline-actions popup-section">
            <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
              上一页
            </Button>
            <span>
              {page} / {pageCount} 页
            </span>
            <Button
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </Button>
          </div>
        )}
        {canManage && canViewApartments && canViewLandlords && (
          <>
            {apartmentOptions.length > 0 ? (
              <Button
                block
                color="primary"
                disabled={!apartmentId[0]}
                onClick={() => setSignVisible(true)}
              >
                {apartmentId[0] ? '签订拿房合同' : '先选择公寓再签约'}
              </Button>
            ) : (
              <p className="empty-hint">没有可选择的公寓。</p>
            )}
            <MasterLeaseSignPopup
              apartmentId={apartmentId[0] ?? ''}
              visible={signVisible}
              onClose={() => setSignVisible(false)}
              onSuccess={async () => {
                await list.refetch();
                await expiring.refetch();
              }}
              canViewLandlords={canViewLandlords}
            />
          </>
        )}
      </Section>
    </div>
  );
}
