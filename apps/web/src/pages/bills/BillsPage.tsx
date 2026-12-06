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
import { useSearchParams } from 'react-router-dom';
import {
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
import MonthField from '../../components/MonthField';
import BillStatementCard from './BillStatementCard';
import BatchMeterReadingPopup from './BatchMeterReadingPopup';
import PendingBillsSummary from './PendingBillsSummary';
import { exportStatements } from './export-statements';
import { statementStatus } from './statement-status';

const DISPLAY_BATCH = 20;
const statuses = ['未收齐', '全部', '已结清', '待退款'];

const sortOptions = [
  { value: 'issued', label: '按出账时间排序' },
  { value: 'amount', label: '按金额排序' },
];

/** 以应收截止月份浏览账单。 */
export default function BillsPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const currentMonth = businessToday().slice(0, 7);
  const [dueToday, setDueToday] = useState(() => params.get('due') === 'today');
  const [month, setMonth] = useState(() => {
    const requestedMonth = params.get('month') ?? '';
    return !dueToday && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth)
      ? requestedMonth
      : currentMonth;
  });
  const [status, setStatus] = useState('未收齐');
  const [sort, setSort] = useState('issued');
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(DISPLAY_BATCH);
  const [batchMeterOpen, setBatchMeterOpen] = useState(false);
  const canView = hasPermission(user, 'bill:view');
  const monthlyBills = useBillStatements({ billingMonth: month }, canView);
  const dueTodayBills = useBillStatements(
    { billingMonth: month, dueToday: true },
    canView && dueToday,
  );
  const pending = useBillsControllerList(
    { status: 'PENDING', pageSize: 100 },
    {
      query: {
        enabled: canView && hasPermission(user, 'meter:record'),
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
      lease?.room?.apartment?.name,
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
    <PrimaryPageLayout title={moduleLabels.billing}>
      {!canView ? (
        <p>当前账号没有查看账单的权限。</p>
      ) : (
        <>
          {monthlyBills.data && (
            <PendingBillsSummary month={month} bills={monthlyBills.data} />
          )}
          <div className="flex items-center justify-between gap-3 flex-wrap max-lg:flex-wrap max-lg:gap-y-1">
            <MonthField
              appearance="borderless"
              label="选择账单月份"
              value={month}
              onChange={selectMonth}
            />
            <div className="flex items-center gap-2 max-lg:flex-wrap max-lg:gap-y-1">
              <Button
                aria-label="搜索账单"
                aria-expanded={searchOpen}
                size="small"
                onClick={() => {
                  setSearchOpen(!searchOpen);
                  setSearch('');
                }}
              >
                <SearchOutline />
              </Button>
              <Button
                aria-label="更多账单操作"
                aria-expanded={moreOpen}
                size="small"
                onClick={() => setMoreOpen(true)}
              >
                <MoreOutline />
              </Button>
              {!!pendingMeterBills.length && (
                <Button size="small" onClick={() => setBatchMeterOpen(true)}>
                  批量补抄水电
                </Button>
              )}
            </div>
          </div>
          {searchOpen && (
            <SearchBar
              className="list-search"
              aria-label="搜索账单号、租客或房间"
              placeholder="搜索账单号、租客或房间"
              value={search}
              onChange={(value) => {
                setSearch(value);
                setLimit(DISPLAY_BATCH);
              }}
            />
          )}
          <Tabs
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
            className="flex items-center justify-between gap-3 flex-wrap my-3 mx-0 text-muted text-[12px]
            [&_h2]:text-[16px] [&_h2]:text-ink [&_h2]:m-0 [&_small]:ml-2 [&_small]:text-muted max-lg:my-0"
          >
            <h2>账单明细{query.data && <small>{bills.length} 张</small>}</h2>
            <Segmented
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
            emptyDescription="暂无符合条件的账单"
            onRetry={() => void query.refetch()}
          >
            <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,315px),1fr))] max-lg:gap-2">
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
            visible={moreOpen}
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
