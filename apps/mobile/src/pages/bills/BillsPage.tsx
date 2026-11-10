import { SearchBar, Tabs } from 'antd-mobile';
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
  const overdue = params.get('overdue') === '1';
  const query = useBillsControllerList({
    period,
    status:
      status === 'ALL' ? undefined : (status as BillsControllerListStatus),
    keyword: keyword || undefined,
    overdue: overdue || undefined,
    pageSize: 100,
  });
  const bills = query.data?.data.items ?? [];
  const changeStatus = (key: string) => {
    setStatus(key);
    setParams(key === 'ALL' ? {} : { status: key }, { replace: true });
  };

  return (
    <div className="page">
      <div className="page-title">
        <MonthField value={period} onChange={setPeriod} />
      </div>
      <div className="filter-panel">
        <SearchBar
          className="mobile-search"
          placeholder="搜索房间号或租客"
          value={keyword}
          onChange={setKeyword}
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
      <BillDetailPopup
        billId={selectedId}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
