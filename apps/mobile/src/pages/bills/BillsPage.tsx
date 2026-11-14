import { Button, SearchBar, Tabs } from 'antd-mobile';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useBillsControllerList } from '@rental-hub/api-client';
import type { BillsControllerListStatus } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import MonthField from '../../components/MonthField';
import StatusTag from '../../components/StatusTag';
import { billStatusLabels } from '../../lib/labels';
import { currentMonth, formatDate, formatMoney } from '../../lib/format';
import BillDetailPopup from './BillDetailPopup';

const tabs = [
  { key: 'ALL', title: '全部' },
  { key: 'PENDING', title: '待抄表' },
  { key: 'UNVERIFIED', title: '待确认' },
  { key: 'UNPAID', title: '待收款' },
  { key: 'PARTIAL', title: '部分收款' },
  { key: 'PAID', title: '已结清' },
  { key: 'REFUND_PENDING', title: '待退款' },
];
const BILLS_PAGE_SIZE = 20;

/** 按账期和收款状态浏览账单。 */
export default function BillsPage() {
  const [params, setParams] = useSearchParams();
  const initial = params.get('status') ?? 'ALL';
  const [status, setStatus] = useState(
    tabs.some((tab) => tab.key === initial) ? initial : 'ALL',
  );
  const [period, setPeriod] = useState(currentMonth);
  const [keyword, setKeyword] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const overdue = params.get('overdue') === '1';
  const query = useBillsControllerList({
    page,
    pageSize: BILLS_PAGE_SIZE,
    period: overdue ? undefined : period,
    status:
      status === 'ALL' ? undefined : (status as BillsControllerListStatus),
    keyword: keyword || undefined,
    overdue: overdue || undefined,
  });
  const bills = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / BILLS_PAGE_SIZE));
  const changeStatus = (key: string) => {
    setStatus(key);
    setPage(1);
    setParams(
      {
        ...(key === 'ALL' ? {} : { status: key }),
        ...(overdue ? { overdue: '1' } : {}),
      },
      { replace: true },
    );
  };

  return (
    <div className="page">
      <div className="page-title">
        {overdue ? (
          <div className="inline-actions">
            <strong>全部账期的逾期账单</strong>
            <Button
              onClick={() => {
                setPage(1);
                setParams(status === 'ALL' ? {} : { status }, {
                  replace: true,
                });
              }}
            >
              清除逾期筛选
            </Button>
          </div>
        ) : (
          <MonthField
            value={period}
            onChange={(value) => {
              setPage(1);
              setPeriod(value);
            }}
          />
        )}
      </div>
      <div className="filter-panel">
        <SearchBar
          className="mobile-search"
          placeholder="搜索房间号或租客"
          value={keyword}
          onChange={(value) => {
            setPage(1);
            setKeyword(value);
          }}
        />
        <Tabs
          className="mobile-tabs"
          activeKey={status}
          onChange={changeStatus}
        >
          {tabs.map((tab) => (
            <Tabs.Tab key={tab.key} title={tab.title} />
          ))}
        </Tabs>
      </div>
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!bills.length}
        onRetry={() => void query.refetch()}
      >
        <div>
          {bills.map((bill) => (
            <EntityCard
              key={bill.id}
              title={bill.name ?? bill.ref}
              subtitle={`${bill.lease?.tenant?.name ?? '未知租客'} · 截止 ${formatDate(bill.dueDate)}`}
              status={
                <StatusTag
                  status={bill.status}
                  label={billStatusLabels[bill.status]}
                />
              }
              onClick={() => setSelectedId(bill.id)}
              ariaLabel={`查看账单${bill.name ?? bill.ref}`}
              opensDialog
            >
              <div className="entity-metrics">
                <div className="metric">
                  <span className="metric-label">账单金额</span>
                  <strong className="metric-value">
                    {formatMoney(bill.totalAmount)}
                  </strong>
                </div>
                <div className="metric">
                  <span className="metric-label">已收金额</span>
                  <strong className="metric-value">
                    {formatMoney(bill.paidAmount)}
                  </strong>
                </div>
                <div className="metric">
                  <span className="metric-label">
                    {bill.totalAmount < 0 ? '待退金额' : '待收余额'}
                  </span>
                  <strong className="metric-value income">
                    {formatMoney(
                      bill.totalAmount < 0
                        ? Math.max(0, bill.paidAmount - bill.totalAmount)
                        : Math.max(0, bill.confirmedAmount - bill.paidAmount),
                    )}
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
            {page} / {pageCount} 页，共 {total} 条
          </span>
          <Button
            disabled={page >= pageCount}
            onClick={() => setPage(page + 1)}
          >
            下一页
          </Button>
        </div>
      )}
      <BillDetailPopup
        billId={selectedId}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
