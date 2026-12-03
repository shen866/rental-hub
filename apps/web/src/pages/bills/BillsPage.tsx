import { MoreOutline, SearchOutline } from 'antd-mobile-icons';
import {
  ActionSheet,
  Button,
  InfiniteScroll,
  SearchBar,
  Tabs,
} from 'antd-mobile';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useBillsControllerList,
  billName,
  billBillingMonth,
  billsControllerStatements,
  getBillsControllerStatementsQueryKey,
  type BillStatementDto,
} from '@rental-hub/api-client';
import fieldStyles from '../../styles/fields.module.css';
import tabStyles from '../../styles/page-tabs.module.css';
import PickerField from '../../components/PickerField';
import ModuleHeader from '../../layout/ModuleHeader';
import AsyncContent from '../../components/AsyncContent';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { businessToday } from '../../lib/format';
import BillMonthPicker from './BillMonthPicker';
import BillStatementCard from './BillStatementCard';
import BatchMeterReadingPopup from './BatchMeterReadingPopup';
import PendingBillsSummary from './PendingBillsSummary';
import { exportStatements } from './export-statements';
import { statementStatus } from './statement-status';
import styles from './BillsPage.module.css';

const DISPLAY_BATCH = 20;
const statuses = ['未收齐', '全部', '待收款', '部分收款', '已结清', '待退款'];

const sortOptions = [
  { value: 'issued', label: '按出账时间排序' },
  { value: 'amount', label: '按金额排序' },
];

/** 读取完整月份以计算票面、收退汇总，避免按已滚动的页数统计。 */
async function loadMonth(
  billingMonth: string,
  dueToday: boolean,
  signal: AbortSignal,
) {
  const bills = new Map<string, BillStatementDto>();
  const pageSize = 100;
  for (let page = 1; ; page++) {
    const { data } = await billsControllerStatements(
      { billingMonth, dueToday: dueToday || undefined, page, pageSize },
      { signal },
    );
    for (const bill of data.items) bills.set(bill.id, bill);
    if (!data.items.length || page * pageSize >= data.total) break;
  }
  return [...bills.values()];
}

/** 以应收截止月份浏览账单。 */
export default function BillsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const currentMonth = businessToday().slice(0, 7);
  const dueToday = params.get('due') === 'today';
  const requestedMonth = dueToday ? currentMonth : params.get('month');
  const month =
    requestedMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth)
      ? requestedMonth
      : currentMonth;
  const [status, setStatus] = useState('未收齐');
  const [sort, setSort] = useState('issued');
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(DISPLAY_BATCH);
  const [batchMeterOpen, setBatchMeterOpen] = useState(false);
  const canView = hasPermission(user, 'bill:view');
  const query = useQuery({
    queryKey: [
      ...getBillsControllerStatementsQueryKey({
        billingMonth: month,
        dueToday: dueToday || undefined,
      }),
      'monthly-register',
    ],
    queryFn: ({ signal }) => loadMonth(month, dueToday, signal),
    enabled: canView,
  });
  const pending = useBillsControllerList(
    { status: 'PENDING', pageSize: 100 },
    {
      query: {
        enabled: canView && hasPermission(user, 'meter:record'),
      },
    },
  );
  const pendingMeterBills = (pending.data?.data.items ?? [])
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

  const all = query.data ?? [];
  const keyword = search.trim().toLocaleLowerCase();
  const bills = all.filter((bill) => {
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
    setParams({ month }, { replace: true });
    setLimit(DISPLAY_BATCH);
  }
  return (
    <div className={styles.page}>
      <ModuleHeader module="billing" />
      {!canView ? (
        <p>当前账号没有查看账单的权限。</p>
      ) : (
        <>
          {query.data && !dueToday && (
            <PendingBillsSummary month={month} bills={all} />
          )}
          <div className={styles.toolbar}>
            <BillMonthPicker
              month={month}
              currentMonth={currentMonth}
              onSelect={selectMonth}
            />
            <div className={styles.tools}>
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
              className={fieldStyles.listSearch}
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
            className={tabStyles.contentTabs}
            style={{ '--content-padding': '0' }}
            aria-label="账单状态"
            activeKey={dueToday ? '今日到期' : status}
            onChange={(value) => {
              if (value === '今日到期') setParams({ due: 'today' });
              else {
                if (dueToday) setParams({ month: currentMonth });
                setStatus(value);
              }
              setLimit(DISPLAY_BATCH);
            }}
          >
            {[...statuses, ...(month === currentMonth ? ['今日到期'] : [])].map(
              (key) => (
                <Tabs.Tab className={tabStyles.tabItem} key={key} title={key} />
              ),
            )}
          </Tabs>
          <div className={styles.heading}>
            <h2>账单明细{query.data && <small>{bills.length} 张</small>}</h2>
            <PickerField
              title="账单排序方式"
              triggerVariant="inline"
              options={sortOptions}
              value={[sort]}
              onChange={([value]) => {
                setSort(value);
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
            <div className={styles.grid}>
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
    </div>
  );
}
