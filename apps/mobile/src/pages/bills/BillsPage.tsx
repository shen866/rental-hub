import { receivableName } from '@rental-hub/api-client';
import ModuleHeader from '../../components/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import CardListLoader from '../../components/CardListLoader';
import { Button } from 'antd-mobile';
import { SearchBar } from '../../components/FieldControls';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  billsControllerList,
  getBillsControllerListQueryKey,
  useBillsControllerStatusCounts,
} from '@rental-hub/api-client';
import type { BillsControllerListStatus } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import MonthField from '../../components/MonthField';
import StatusTag from '../../components/StatusTag';
import StatusFilter from '../../components/StatusFilter';
import ViewSwitch from '../../components/ViewSwitch';
import { billStatusLabels } from '../../lib/labels';
import { currentMonth, formatDate, formatMoney } from '../../lib/format';
import BillDetailPopup from './BillDetailPopup';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import Section from '../../components/Section';
import BatchMeterReadingPopup from './BatchMeterReadingPopup';
import LeaseBillGroups from './LeaseBillGroups';
import BillReceivablesCard from './BillReceivablesCard';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';

const tabs = [
  { key: 'ALL', title: '未结应收' },
  { key: 'PENDING', title: '待抄表' },
  { key: 'UNPAID', title: '待收款' },
  { key: 'PARTIAL', title: '部分收款' },
  { key: 'REFUND_PENDING', title: '待退款' },
];
const BILLS_PAGE_SIZE = 20;

/** 按账期和收款状态浏览账单。 */
export default function BillsPage() {
  const { user } = useAuth();
  const canView = hasPermission(user, 'bill:view');
  const canManage = hasPermission(user, 'bill:manage');
  const [params, setParams] = useSearchParams();
  const initial = params.get('status') ?? 'ALL';
  const [status, setStatus] = useState(
    tabs.some((tab) => tab.key === initial) ? initial : 'ALL',
  );
  const [viewMode, setViewMode] = useState<'bill' | 'lease'>(
    params.get('collect') === '1' ? 'lease' : 'bill',
  );
  const [period, setPeriod] = useState(currentMonth);
  const [keyword, setKeyword] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    params.get('billId'),
  );
  const [batchMeterOpen, setBatchMeterOpen] = useState(false);
  const overdue = params.get('overdue') === '1';
  const leaseIdFilter = params.get('leaseId') ?? undefined;
  const collectLeaseId = params.get('leaseId') ?? undefined;
  const autoCollect = params.get('collect') === '1';
  const query = useCardList(
    billsControllerList,
    getBillsControllerListQueryKey,
    {
      pageSize: BILLS_PAGE_SIZE,
      period: overdue || leaseIdFilter ? undefined : period,
      leaseId: leaseIdFilter,
      status:
        status === 'ALL' ? undefined : (status as BillsControllerListStatus),
      unsettled: status === 'REFUND_PENDING' ? undefined : true,
      keyword: keyword || undefined,
      overdue: overdue || undefined,
    },
    { query: { enabled: canView && viewMode === 'bill' } },
  );
  const counts = useBillsControllerStatusCounts(
    { keyword: keyword || undefined, leaseId: leaseIdFilter },
    { query: { enabled: canView && viewMode === 'bill' } },
  );
  const bills = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
  const statusCounts = useListStatusCounts(
    tabs.map((tab) => tab.key),
    (value) => ({
      period: overdue || leaseIdFilter ? undefined : period,
      leaseId: leaseIdFilter,
      status:
        value === 'ALL' ? undefined : (value as BillsControllerListStatus),
      unsettled: value === 'REFUND_PENDING' ? undefined : true,
      keyword: keyword || undefined,
      overdue: overdue || undefined,
    }),
    billsControllerList,
    getBillsControllerListQueryKey,
    canView && viewMode === 'bill',
  );
  const pendingMeterBills = bills
    .filter((bill) => bill.status === 'PENDING')
    .map((bill) => ({
      id: bill.id,
      leaseId: bill.leaseId,
      name: receivableName(bill),
      periodStart: bill.periodStart,
    }));
  const changeStatus = (key: string) => {
    setStatus(key);

    setParams(
      {
        ...(key === 'ALL' ? {} : { status: key }),
        ...(overdue ? { overdue: '1' } : {}),
        ...(leaseIdFilter ? { leaseId: leaseIdFilter } : {}),
      },
      { replace: true },
    );
  };
  const closeBillDetail = () => {
    setSelectedId(null);
    const next = new URLSearchParams(params);
    next.delete('billId');
    setParams(next, { replace: true });
  };

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="finance" />
      {canView && <BillReceivablesCard />}
      {!canView ? (
        <Section>
          <p className={layoutStyles.emptyHint}>当前账号没有查看账单的权限。</p>
        </Section>
      ) : (
        <>
          <div className={layoutStyles.pageTitle}>
            <ViewSwitch<typeof viewMode>
              label="账单显示方式"
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'bill', label: '账单列表' },
                { value: 'lease', label: '按租约汇总' },
              ]}
            />
            <div className={layoutStyles.inlineActions}>
              {viewMode === 'lease' ? (
                <strong>{overdue ? '逾期租约' : '所有未结租约'}</strong>
              ) : leaseIdFilter ? (
                <>
                  <strong>该租约未结账单</strong>
                  <Button
                    onClick={() => {
                      const next = new URLSearchParams(params);
                      next.delete('leaseId');
                      setParams(next, { replace: true });
                    }}
                  >
                    清除租约筛选
                  </Button>
                </>
              ) : overdue ? (
                <>
                  <strong>全部账期的逾期账单</strong>
                  <Button
                    onClick={() => {
                      const next = new URLSearchParams(params);
                      next.delete('overdue');
                      if (status === 'ALL') next.delete('status');
                      else next.set('status', status);
                      setParams(next, { replace: true });
                    }}
                  >
                    清除逾期筛选
                  </Button>
                </>
              ) : (
                <MonthField
                  value={period}
                  onChange={(value) => {
                    setPeriod(value);
                  }}
                />
              )}
            </div>
          </div>
          <div className={layoutStyles.filterPanel}>
            {canManage &&
              viewMode === 'bill' &&
              status === 'PENDING' &&
              pendingMeterBills.length > 0 && (
                <Button size="small" onClick={() => setBatchMeterOpen(true)}>
                  批量补录已加载账单读数
                </Button>
              )}
            <SearchBar
              placeholder="搜索房间号或租客"
              value={keyword}
              onChange={(value) => {
                setKeyword(value);
              }}
            />
            {viewMode === 'bill' &&
              !overdue &&
              (counts.data?.data.overdue ?? 0) > 0 && (
                <Button
                  size="small"
                  color="warning"
                  fill="outline"
                  loading={counts.isLoading}
                  onClick={() => {
                    setStatus('ALL');

                    const next = new URLSearchParams(params);
                    next.set('overdue', '1');
                    next.delete('status');
                    setParams(next, { replace: true });
                  }}
                >
                  逾期 {counts.data?.data.overdue} 笔 · 前往处理
                </Button>
              )}
            {viewMode === 'bill' && (
              <StatusFilter
                options={tabs.map((tab) => ({
                  value: tab.key,
                  label: `${tab.title} ${statusCounts.get(tab.key) ?? 0}`,
                }))}
                value={status}
                onChange={changeStatus}
              />
            )}
          </div>
          {viewMode === 'lease' ? (
            <LeaseBillGroups
              keyword={keyword}
              overdue={overdue}
              canManage={canManage}
              leaseId={collectLeaseId}
              autoCollect={autoCollect}
            />
          ) : (
            <>
              <AsyncContent
                loading={query.isLoading}
                error={query.isFetchNextPageError ? null : query.error}
                empty={!bills.length}
                onRetry={() => void query.refetch()}
              >
                <div className={layoutStyles.entityList}>
                  {bills.map((bill) => (
                    <EntityCard
                      key={bill.id}
                      entityType="bill"
                      title={receivableName(bill)}
                      subtitle={`${bill.lease?.tenant?.name ?? '未知租客'} · 截止 ${formatDate(bill.dueDate)}`}
                      status={
                        <StatusTag
                          status={bill.status}
                          label={billStatusLabels[bill.status]}
                        />
                      }
                      onClick={() => setSelectedId(bill.id)}
                      ariaLabel={`查看账单${receivableName(bill)}`}
                      opensDialog
                    >
                      <div className={metricStyles.entityMetrics}>
                        <div className={metricStyles.metric}>
                          <span className={metricStyles.metricLabel}>
                            账单金额
                          </span>
                          <strong className={metricStyles.metricValue}>
                            {formatMoney(bill.totalAmount)}
                          </strong>
                        </div>
                        <div className={metricStyles.metric}>
                          <span className={metricStyles.metricLabel}>
                            已收金额
                          </span>
                          <strong className={metricStyles.metricValue}>
                            {formatMoney(bill.paidAmount)}
                          </strong>
                        </div>
                        <div className={metricStyles.metric}>
                          <span className={metricStyles.metricLabel}>
                            {bill.totalAmount < 0 ? '待退金额' : '待收余额'}
                          </span>
                          <strong
                            className={`${metricStyles.metricValue} ${metricStyles.income}`}
                          >
                            {formatMoney(
                              bill.totalAmount < 0
                                ? Math.max(
                                    0,
                                    bill.paidAmount - bill.totalAmount,
                                  )
                                : Math.max(
                                    0,
                                    bill.confirmedAmount - bill.paidAmount,
                                  ),
                            )}
                          </strong>
                        </div>
                      </div>
                    </EntityCard>
                  ))}
                </div>
              </AsyncContent>
              {total > 0 && <CardListLoader query={query} />}
              <BatchMeterReadingPopup
                bills={pendingMeterBills}
                visible={batchMeterOpen}
                onClose={() => setBatchMeterOpen(false)}
              />
            </>
          )}
        </>
      )}
      <BillDetailPopup billId={selectedId} onClose={closeBillDetail} />
    </div>
  );
}
