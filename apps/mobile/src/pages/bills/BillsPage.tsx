import { Button, Dialog, SearchBar, Tabs, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useBillsControllerGenerate,
  useBillsControllerList,
  useBillsControllerStatusCounts,
} from '@rental-hub/api-client';
import type { BillsControllerListStatus } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import MonthField from '../../components/MonthField';
import StatusTag from '../../components/StatusTag';
import { billStatusLabels } from '../../lib/labels';
import { currentMonth, formatDate, formatMoney } from '../../lib/format';
import BillDetailPopup from './BillDetailPopup';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';
import BillBillingFailures from './BillBillingFailures';
import BatchMeterReadingPopup from './BatchMeterReadingPopup';
import LeaseBillGroups from './LeaseBillGroups';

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
  const { user } = useAuth();
  const canView = hasPermission(user, 'bill:view');
  const canManage = hasPermission(user, 'bill:manage');
  const queryClient = useQueryClient();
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
  const [page, setPage] = useState(1);
  const overdue = params.get('overdue') === '1';
  const leaseIdFilter = params.get('leaseId') ?? undefined;
  const collectLeaseId = params.get('leaseId') ?? undefined;
  const autoCollect = params.get('collect') === '1';
  const query = useBillsControllerList(
    {
      page,
      pageSize: BILLS_PAGE_SIZE,
      period: overdue || leaseIdFilter ? undefined : period,
      leaseId: leaseIdFilter,
      status:
        status === 'ALL' ? undefined : (status as BillsControllerListStatus),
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
  const pageCount = Math.max(1, Math.ceil(total / BILLS_PAGE_SIZE));
  const pendingMeterBills = bills
    .filter((bill) => bill.status === 'PENDING')
    .map((bill) => ({
      id: bill.id,
      leaseId: bill.leaseId,
      name: bill.name ?? bill.ref,
      periodStart: bill.periodStart,
    }));
  const generate = useBillsControllerGenerate({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '到期账单生成完成' });
        await queryClient.invalidateQueries({
          queryKey: ['/api/v1/staff/bills'],
        });
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const generateBills = async () => {
    if (
      await Dialog.confirm({
        content: '按各租约的出账日期补出所有到期账单；重复执行不会重复出账。',
        confirmText: '生成账单',
        cancelText: '取消',
      })
    ) {
      generate.mutate({ data: {} });
    }
  };
  const changeStatus = (key: string) => {
    setStatus(key);
    setPage(1);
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
    <div className="page">
      {!canView ? (
        <Section title="账单">
          {canManage ? (
            <>
              <p className="empty-hint">
                当前账号可生成到期账单，但没有查看账单的权限。
              </p>
              <Button
                color="primary"
                loading={generate.isPending}
                disabled={generate.isPending}
                onClick={() => void generateBills()}
              >
                生成到期账单
              </Button>
            </>
          ) : (
            <p className="empty-hint">当前账号没有查看账单的权限。</p>
          )}
        </Section>
      ) : (
        <>
          <Tabs
            className="mobile-tabs"
            activeKey={viewMode}
            onChange={(key) => {
              setViewMode(key as 'bill' | 'lease');
              setPage(1);
            }}
          >
            <Tabs.Tab title="按账单" key="bill" />
            <Tabs.Tab title="按租约汇总" key="lease" />
          </Tabs>
          <div className="page-title">
            <div className="inline-actions">
              {viewMode === 'lease' ? (
                <strong>{overdue ? '逾期租约' : '所有未结租约'}</strong>
              ) : leaseIdFilter ? (
                <>
                  <strong>该租约全部账期</strong>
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
                      setPage(1);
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
                    setPage(1);
                    setPeriod(value);
                  }}
                />
              )}
              {canManage && (
                <Button
                  size="small"
                  color="primary"
                  loading={generate.isPending}
                  disabled={generate.isPending}
                  onClick={() => void generateBills()}
                >
                  生成到期账单
                </Button>
              )}
              {canManage &&
                viewMode === 'bill' &&
                status === 'PENDING' &&
                pendingMeterBills.length > 0 && (
                  <Button size="small" onClick={() => setBatchMeterOpen(true)}>
                    批量补录本页读数
                  </Button>
                )}
            </div>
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
                    setPage(1);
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
              <Tabs
                className="mobile-tabs"
                activeKey={status}
                onChange={changeStatus}
              >
                {tabs.map((tab) => (
                  <Tabs.Tab key={tab.key} title={tab.title} />
                ))}
              </Tabs>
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
                      onClick={() => {
                        if (bill.status !== 'UNVERIFIED')
                          setSelectedId(bill.id);
                      }}
                      ariaLabel={`查看账单${bill.name ?? bill.ref}`}
                      opensDialog={bill.status !== 'UNVERIFIED'}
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
              {total > 0 && (
                <div className="inline-actions popup-section">
                  <Button
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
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
              <BillBillingFailures canManage={canManage} />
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
