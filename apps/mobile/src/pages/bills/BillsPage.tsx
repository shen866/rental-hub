import { CloseOutline, UnorderedListOutline } from 'antd-mobile-icons';
import { List } from 'antd-mobile';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { billName, billBillingMonth } from '@rental-hub/api-client';
import {
  billsControllerList,
  getBillsControllerListQueryKey,
  useBillsControllerStatusCounts,
} from '@rental-hub/api-client';
import type { BillsControllerListStatus } from '@rental-hub/api-client';
import MonthlyFinanceStats from '../../components/MonthlyFinanceStats';
import ActionButton from '../../components/ActionButton';
import FinanceSummaryAction from '../../components/FinanceSummaryAction';
import ModuleHeader from '../../components/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import StatusFilter from '../../components/StatusFilter';
import CardListLoader from '../../components/CardListLoader';
import { SearchBar } from '../../components/FieldControls';
import AsyncContent from '../../components/AsyncContent';
import PickerField from '../../components/PickerField';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import Section from '../../components/Section';
import BillingPeriods from './BillingPeriods';
import BillCard from './BillCard';
import BillDetailPopup from './BillDetailPopup';
import BatchMeterReadingPopup from './BatchMeterReadingPopup';
import LeaseBillGroups from './LeaseBillGroups';
import PendingBillsSummary from './PendingBillsSummary';
import layoutStyles from '../../styles/layout.module.css';

const tabs = [
  { key: 'UNPAID', title: '未结清' },
  { key: 'PENDING', title: '待抄表' },
  { key: 'REFUND_PENDING', title: '待退款' },
];
const DEFAULT_STATUS = 'UNPAID';
const BILLS_PAGE_SIZE = 20;

/** 按收款状态浏览全部账期账单。 */
export default function BillsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();

  const [viewMode, setViewMode] = useState<'bill' | 'lease' | 'billingPeriod'>(
    params.get('collect') === '1' ? 'lease' : 'bill',
  );
  const [keyword, setKeyword] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    params.get('billId'),
  );
  const [batchMeterOpen, setBatchMeterOpen] = useState(false);

  const canView = hasPermission(user, 'bill:view');
  const overdue = params.get('overdue') === '1';
  const requestedStatus = params.get('status');
  const status =
    tabs.find((tab) => tab.key === requestedStatus)?.key ??
    (overdue ? 'ALL' : DEFAULT_STATUS);
  const leaseIdFilter = params.get('leaseId') ?? undefined;

  const query = useCardList(
    billsControllerList,
    getBillsControllerListQueryKey,
    {
      pageSize: BILLS_PAGE_SIZE,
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
  const statusCounts = useListStatusCounts(
    tabs.map((tab) => tab.key),
    (value) => ({
      leaseId: leaseIdFilter,
      status:
        value === 'ALL' ? undefined : (value as BillsControllerListStatus),
      unsettled: value === 'REFUND_PENDING' ? undefined : true,
      keyword: keyword || undefined,
    }),
    billsControllerList,
    getBillsControllerListQueryKey,
    canView && viewMode === 'bill',
  );

  const canCollect = hasPermission(user, 'payment:collect');
  const collectLeaseId = params.get('leaseId') ?? undefined;
  const autoCollect = params.get('collect') === '1';
  const bills = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
  const pendingMeterBills = bills
    .filter((bill) => bill.status === 'PENDING')
    .map((bill) => ({
      id: bill.id,
      leaseId: bill.leaseId,
      name: billName(bill),
      readingMonth: bill.billingCycleStart.slice(0, 7),
      billingMonth: billBillingMonth(bill),
      roomLabel:
        `${bill.lease?.room?.apartment?.name ?? ''} ${bill.lease?.room?.roomNo ?? ''}`.trim(),
    }));

  /** 切换账单状态筛选并同步页面查询条件。 */
  const changeStatus = (key: string) => {
    const next = new URLSearchParams(params);
    if (key === 'overdue') {
      next.set('overdue', '1');
      next.delete('status');
    } else {
      next.set('status', key);
      next.delete('overdue');
    }
    setParams(next, { replace: true });
  };
  const closeBillDetail = () => {
    setSelectedId(null);
    const next = new URLSearchParams(params);
    next.delete('billId');
    setParams(next, { replace: true });
  };
  const clearLeaseFilter = () => {
    const next = new URLSearchParams(params);
    next.delete('leaseId');
    next.delete('collect');
    setParams(next, { replace: true });
  };

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="finance"
        right={canView && <MonthlyFinanceStats kind="bills" />}
      />
      {!canView ? (
        <Section>
          <p className={layoutStyles.emptyHint}>当前账号没有查看账单的权限。</p>
        </Section>
      ) : (
        <>
          <div className={layoutStyles.listFilters}>
            <FinanceSummaryAction label="应收汇总">
              <PendingBillsSummary />
            </FinanceSummaryAction>
            <SearchBar
              className={layoutStyles.listSearch}
              placeholder="搜索房间号或租客"
              value={keyword}
              onChange={setKeyword}
            />
            <PickerField<typeof viewMode>
              title="账单显示方式"
              triggerVariant="text"
              options={[
                { value: 'bill', label: '按账单' },
                { value: 'billingPeriod', label: '按账期' },
                { value: 'lease', label: '按租约' },
              ]}
              value={[viewMode]}
              onChange={([next]) => setViewMode(next)}
            />
            {leaseIdFilter && (
              <ActionButton
                icon={<CloseOutline />}
                fill="none"
                size="small"
                onClick={clearLeaseFilter}
              >
                清除租约筛选
              </ActionButton>
            )}
            {overdue && viewMode === 'lease' && (
              <ActionButton
                icon={<CloseOutline />}
                fill="none"
                size="small"
                onClick={() => changeStatus(DEFAULT_STATUS)}
              >
                逾期租约 · 清除筛选
              </ActionButton>
            )}
            {hasPermission(user, 'meter:record') &&
              viewMode === 'bill' &&
              status === 'PENDING' &&
              pendingMeterBills.length > 0 && (
                <ActionButton
                  icon={<UnorderedListOutline />}
                  size="small"
                  onClick={() => setBatchMeterOpen(true)}
                >
                  批量补录已加载账单读数
                </ActionButton>
              )}
            {viewMode === 'bill' && (
              <StatusFilter
                options={[
                  ...tabs.map(({ key, title }) => ({
                    value: key,
                    label: `${title} ${statusCounts.get(key) ?? ''}`.trim(),
                  })),
                  ...(overdue || (counts.data?.data.overdue ?? 0) > 0
                    ? [
                        {
                          value: 'overdue',
                          label:
                            `逾期 ${counts.data?.data.overdue ?? ''}`.trim(),
                        },
                      ]
                    : []),
                ]}
                value={overdue ? 'overdue' : status}
                onChange={changeStatus}
              />
            )}
          </div>
          {viewMode === 'billingPeriod' ? (
            <BillingPeriods
              keyword={keyword || undefined}
              leaseId={leaseIdFilter}
              onSelect={setSelectedId}
            />
          ) : viewMode === 'lease' ? (
            <LeaseBillGroups
              keyword={keyword}
              overdue={overdue}
              canManage={canCollect}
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
                <List>
                  {bills.map((bill) => (
                    <BillCard
                      key={bill.id}
                      bill={bill}
                      onClick={() => setSelectedId(bill.id)}
                    />
                  ))}
                </List>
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
