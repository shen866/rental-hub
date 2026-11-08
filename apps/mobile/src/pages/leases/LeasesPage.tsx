import { Selector, Tabs } from 'antd-mobile';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useLeasesControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import StatusTag from '../../components/StatusTag';
import { leaseStatusLabels } from '../../lib/labels';
import { formatDate, formatMoney } from '../../lib/format';

const tabs = [
  { key: 'ALL', title: '全部' },
  { key: 'ACTIVE', title: '履约中' },
  { key: 'PENDING_PAYMENT', title: '待首款' },
  { key: 'TERMINATING', title: '退租中' },
  { key: 'FINISHED', title: '已结束' },
];
const finishedStatuses = ['TERMINATED', 'TERMINATED_EARLY', 'RENEWED', 'VOID'];

/** 合同列表支持按公寓和履约状态组合筛选。 */
export default function LeasesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const initial = params.get('status') ?? 'ALL';
  const [status, setStatus] = useState(
    tabs.some((tab) => tab.key === initial) ? initial : 'ALL',
  );
  const [apartmentId, setApartmentId] = useState<string[]>([]);
  const query = useLeasesControllerList({ pageSize: 1000 });
  const apartments = useApartmentsControllerListOptions({ pageSize: 1000 });
  const leases = useMemo(
    () =>
      (query.data?.data.items ?? []).filter((lease) => {
        const statusMatch =
          status === 'ALL' ||
          (status === 'FINISHED'
            ? finishedStatuses.includes(lease.status)
            : lease.status === status);
        const apartmentMatch =
          !apartmentId[0] || lease.room?.apartmentId === apartmentId[0];
        return statusMatch && apartmentMatch;
      }),
    [query.data, status, apartmentId],
  );
  const options = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));

  return (
    <div className="page">
      <div className="filter-panel">
        <Selector
          className="mobile-selector"
          options={options}
          value={apartmentId}
          onChange={setApartmentId}
          showCheckMark={false}
        />
        {options.length > 0 && (
          <div className="metric-label">点击公寓名称筛选，再次点击取消</div>
        )}
        <Tabs
          className="mobile-tabs"
          activeKey={status}
          onChange={(key) => {
            setStatus(key);
            setParams(key === 'ALL' ? {} : { status: key }, { replace: true });
          }}
        >
          {tabs.map((tab) => (
            <Tabs.Tab key={tab.key} title={tab.title} />
          ))}
        </Tabs>
      </div>
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!leases.length}
        onRetry={() => void query.refetch()}
      >
        <div>
          {leases.map((lease) => (
            <EntityCard
              key={lease.id}
              title={`${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''}`}
              subtitle={`${lease.tenant?.name ?? '未知租客'} · ${lease.ref}`}
              status={
                <StatusTag
                  status={lease.status}
                  label={leaseStatusLabels[lease.status]}
                />
              }
              onClick={() => void navigate(`/leases/${lease.id}`)}
              ariaLabel={`查看合同${lease.ref}`}
            >
              <div className="entity-metrics">
                <div className="metric">
                  <span className="metric-label">每期租金</span>
                  <strong className="metric-value">
                    {formatMoney(lease.rentAmount)}
                  </strong>
                </div>
                <div className="metric">
                  <span className="metric-label">起租日期</span>
                  <strong className="metric-value">
                    {formatDate(lease.startDate)}
                  </strong>
                </div>
                <div className="metric">
                  <span className="metric-label">到期日期</span>
                  <strong className="metric-value">
                    {lease.endDate ? formatDate(lease.endDate) : '不定期'}
                  </strong>
                </div>
              </div>
            </EntityCard>
          ))}
        </div>
      </AsyncContent>
    </div>
  );
}
