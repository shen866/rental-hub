import TaskLinks from '../../components/TaskLinks';
import usePageState from '../../hooks/usePageState';
import { MoreOutline, SearchOutline } from 'antd-mobile-icons';
import {
  Segmented,
  ActionSheet,
  Button,
  InfiniteScroll,
  SearchBar,
  Tabs,
} from 'antd-mobile';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  BillsControllerStatementsView,
  useBillsControllerList,
  billName,
  billBillingMonth,
} from '@rental-hub/api-client';

import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import { moduleLabels } from '../../lib/navigation';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { businessToday } from '../../lib/format';
import useBillStatements from './useBillStatements';
import FilteredStatements from './FilteredStatements';
import BillStatementCard from './BillStatementCard';
import BatchMeterReadingPopup from './BatchMeterReadingPopup';
import ApartmentStatistics from '../dashboard/ApartmentStatistics';
import PendingBillsSummary from './PendingBillsSummary';
import { exportStatements } from './export-statements';
import { statementStatus } from './statement-status';

const DISPLAY_BATCH = 20;
const statuses = ['未收齐', '全部', '已结清', '待退款'];

const sortOptions = [
  { value: 'issued', label: '出账时间' },
  { value: 'amount', label: '金额' },
];

/** 以应收截止月份浏览账单。 */
export default function BillsPage() {
  const { propertyId: apartmentId } = useParams();
  const { user, apartment } = useAuth();
  const canExport = !apartment || hasPermission(user, 'data:export');
  const [params] = useSearchParams();
  const [view, setView] = usePageState('statementView', () =>
    apartment || apartmentId
      ? Object.values(BillsControllerStatementsView).find(
          (key) => key === params.get('view'),
        )
      : undefined,
  );
  const currentMonth = businessToday().slice(0, 7);
  const [dueToday, setDueToday] = usePageState(
    'dueToday',
    () => params.get('due') === 'today',
  );
  const [month, setMonth] = usePageState('month', () => {
    const requestedMonth = params.get('month') ?? '';
    return !dueToday && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth)
      ? requestedMonth
      : currentMonth;
  });
  const [viewMonth, setViewMonth] = usePageState<string | undefined>(
    'statementViewMonth',
    () => (params.has('month') ? month : undefined),
  );
  const [filteredKeyword, setFilteredKeyword] = usePageState(
    'filteredKeyword',
    '',
  );
  const [status, setStatus] = usePageState('status', '未收齐');
  const [sort, setSort] = usePageState('sort', 'issued');
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = usePageState('searchOpen', false);
  const [search, setSearch] = usePageState('search', '');
  const [limit, setLimit] = usePageState('limit', DISPLAY_BATCH);
  const [batchMeterOpen, setBatchMeterOpen] = useState(false);
  const canView = hasPermission(user, 'bill:view');
  const monthlyBills = useBillStatements(
    { apartmentId, billingMonth: month },
    canView && !view,
  );
  const dueTodayBills = useBillStatements(
    { apartmentId, billingMonth: month, dueToday: true },
    canView && !view && dueToday,
  );
  const pending = useBillsControllerList(
    { apartmentId, status: 'PENDING', pageSize: 100 },
    {
      query: {
        enabled: canView && !view && hasPermission(user, 'meter:record'),
      },
    },
  );
  const pendingMeterBills = (pending.data?.data.items ?? []).flatMap((bill) => {
    const room = bill.lease?.room;
    if (bill.status !== 'PENDING' || !room) return [];
    return [
      {
        id: bill.id,
        leaseId: bill.leaseId,
        name: billName(bill),
        readingMonth: bill.billingCycleStart.slice(0, 7),
        billingMonth: billBillingMonth(bill),
        room: {
          ...room,
          id: bill.leaseId,
          apartmentName: room.apartment?.name ?? '未标注公寓',
          detail: bill.lease.tenant?.name,
        },
      },
    ];
  });

  const query = dueToday ? dueTodayBills : monthlyBills;
  const keyword = search.trim().toLocaleLowerCase();
  const bills = (query.data ?? []).filter((bill) => {
    const lease = bill.fees[0]?.lease;
    const text = [
      bill.ref,
      lease?.tenant?.name,
      !apartment ? lease?.room?.apartment?.name : undefined,
      lease?.room?.roomNo,
    ]
      .join(' ')
      .toLocaleLowerCase();
    return (
      (dueToday ||
        status === '全部' ||
        (status === '未收齐'
          ? bill.collectibleAmount > 0
          : statementStatus(bill) === status)) &&
      text.includes(keyword)
    );
  });
  // 金额相同时保留接口返回的出账时间倒序。
  if (sort === 'amount') {
    bills.sort(
      (a, b) =>
        (b.collectibleAmount || b.refundAmount) -
        (a.collectibleAmount || a.refundAmount),
    );
  }
  function selectMonth(month: string) {
    setMonth(month);
    setDueToday(false);
    setLimit(DISPLAY_BATCH);
  }

  function selectStatus(value: string) {
    setDueToday(value === '今日到期');
    if (value !== '今日到期') setStatus(value);
    setLimit(DISPLAY_BATCH);
  }
  return (
    <PrimaryPageLayout
      title={moduleLabels.billing}
      actions={
        canView &&
        (apartment || apartmentId) && (
          <ApartmentStatistics
            title="账单"
            onSelect={(next, period) => {
              setFilteredKeyword('');
              setViewMonth(period);
              setView(next);
            }}
          />
        )
      }
    >
      {!canView ? (
        <p>当前账号没有查看账单的权限。</p>
      ) : view ? (
        <FilteredStatements
          view={view}
          month={viewMonth}
          apartmentId={apartmentId}
          search={filteredKeyword}
          setSearch={setFilteredKeyword}
          onClear={() => {
            if (viewMonth) selectMonth(viewMonth);
            setView(undefined);
          }}
        />
      ) : (
        <>
          <PendingBillsSummary
            month={month}
            bills={monthlyBills.data}
            onMonthChange={selectMonth}
            onSelect={(value) => {
              setSearch('');
              selectStatus(value);
            }}
          />
          {apartment && (
            <TaskLinks
              label="财务相关任务"
              items={[
                { label: '收支流水', path: '/payments' },
                ...(hasPermission(user, 'expense:view')
                  ? [{ label: '应付支出', path: '/expenses' }]
                  : []),
                ...(hasPermission(user, 'deposit:view') ||
                hasPermission(user, 'master_lease:view')
                  ? [{ label: '押金台账', path: '/deposits' }]
                  : []),
              ]}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            {(apartment || searchOpen) && (
              <SearchBar
                className="list-search flex-[1_1_10rem] lg:max-w-115"
                aria-label="搜索账单号、租客或房间"
                autoFocus={!apartment}
                placeholder="搜索账单号、租客或房间"
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setLimit(DISPLAY_BATCH);
                }}
              />
            )}
            <div className="ms-auto flex items-center flex-wrap gap-2">
              {!apartment && (
                <Button
                  aria-label="搜索账单"
                  className="touch-action-button text-lg"
                  aria-expanded={searchOpen}
                  size="small"
                  onClick={() => {
                    setSearchOpen(!searchOpen);
                    setSearch('');
                  }}
                >
                  <SearchOutline aria-hidden="true" />
                </Button>
              )}
              {canExport && (
                <Button
                  aria-label="更多账单操作"
                  className="touch-action-button text-lg"
                  aria-expanded={moreOpen}
                  size="small"
                  onClick={() => setMoreOpen(true)}
                >
                  <MoreOutline aria-hidden="true" />
                </Button>
              )}
              {!!pendingMeterBills.length && (
                <Button
                  className="touch-action-button"
                  size="small"
                  onClick={() => setBatchMeterOpen(true)}
                >
                  批量补抄水电
                </Button>
              )}
            </div>
          </div>
          <Tabs
            activeLineMode="fixed"
            className="content-tabs"
            style={{ '--content-padding': '0' }}
            aria-label="账单状态"
            activeKey={dueToday ? '今日到期' : status}
            onChange={selectStatus}
          >
            {[...statuses, ...(month === currentMonth ? ['今日到期'] : [])].map(
              (key) => (
                <Tabs.Tab className="tab-item" key={key} title={key} />
              ),
            )}
          </Tabs>
          <div
            className="flex items-center justify-between gap-3 flex-wrap text-muted text-ui-secondary
            [&_h2]:text-[16px] [&_h2]:text-ink [&_h2]:m-0 [&_small]:ml-2 [&_small]:text-muted"
          >
            <h2>账单明细{query.data && <small>{bills.length} 张</small>}</h2>
            <Segmented
              className="view-switch"
              aria-label="账单排序方式"
              options={sortOptions}
              value={sort}
              onChange={(value) => {
                setSort(value as typeof sort);
                setLimit(DISPLAY_BATCH);
              }}
            />
          </div>
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!bills.length}
            emptyDescription={
              keyword
                ? '没有找到匹配的账单'
                : dueToday
                  ? '今天没有到期账单'
                  : !monthlyBills.data?.length
                    ? '所选月份暂无账单'
                    : `没有「${status}」账单`
            }
            emptyHint={
              !keyword && !dueToday && !monthlyBills.data?.length
                ? '可切换月份查看其他账单'
                : undefined
            }
            onClear={
              keyword ||
              dueToday ||
              (status !== '全部' && monthlyBills.data?.length)
                ? () => {
                    setSearch('');
                    selectStatus('全部');
                  }
                : undefined
            }
            onRetry={() => void query.refetch()}
          >
            <div className="card-grid lg:gap-3">
              {bills.slice(0, limit).map((statement) => (
                <BillStatementCard key={statement.id} statement={statement} />
              ))}
            </div>
            {bills.length > limit && (
              <InfiniteScroll
                hasMore
                loadMore={() => {
                  setLimit((n) => n + DISPLAY_BATCH);
                  return Promise.resolve();
                }}
              />
            )}
          </AsyncContent>
          <ActionSheet
            visible={canExport && moreOpen}
            extra={`${month} · 当前筛选结果 ${bills.length} 张`}
            actions={[
              {
                key: 'export',
                text: '导出账单（CSV）',
                disabled: !query.isSuccess || !bills.length,
                onClick: () => exportStatements(month, bills),
              },
            ]}
            cancelText="取消"
            closeOnAction
            onClose={() => setMoreOpen(false)}
          />
          <BatchMeterReadingPopup
            bills={pendingMeterBills}
            visible={batchMeterOpen}
            onClose={() => setBatchMeterOpen(false)}
          />
        </>
      )}
    </PrimaryPageLayout>
  );
}
