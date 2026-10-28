import { Button, NoticeBar, SearchBar, Tabs, Toast } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useBillsControllerGenerate,
  useBillsControllerList,
  type GenerateBillsResultDto,
} from '@rental-hub/api-client';
import { ListState, PageHeader, Status } from '../../components/UI';
import {
  billStatus,
  outstanding,
  useRentalData,
} from '../../data/RentalDataContext';
import { date, errorMessage, money, period } from '../../lib/format';
import BillingFailures from './BillingFailures';

const PAGE_SIZE = 1000;

export default function BillsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [generationResult, setGenerationResult] =
    useState<GenerateBillsResultDto | null>(null);
  const { bills, pending, overdue, loading, error, refresh, retry } =
    useRentalData();
  const leaseId = params.get('lease') ?? undefined;
  const tab = params.get('status') ?? '全部';
  const leaseBills = useBillsControllerList(
    { leaseId, pageSize: PAGE_SIZE },
    { query: { enabled: Boolean(leaseId) } },
  );
  const generate = useBillsControllerGenerate({
    mutation: {
      onSuccess(response) {
        setGenerationResult(response.data);
        Toast.show(
          `已处理 ${response.data.leaseCount} 份租约，新增 ${response.data.billIds.length} 笔账单`,
        );
        void refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const sourceBills = leaseId ? (leaseBills.data?.data.items ?? []) : bills;
  const filtered = useMemo(
    () =>
      sourceBills.filter(
        (bill) =>
          `${bill.lease.tenant.name}${bill.lease.room.roomNo}${bill.lease.room.apartment.name}`.includes(
            query,
          ) &&
          (tab === '全部' || billStatus(bill) === tab),
      ),
    [sourceBills, query, tab],
  );
  const updateStatus = (status: string) => {
    const next = new URLSearchParams(params);
    if (status === '全部') next.delete('status');
    else next.set('status', status);
    setParams(next);
  };

  return (
    <div className="page standard-page bills-page">
      <PageHeader
        eyebrow="RECEIVABLE"
        title={leaseId ? '指定租约账单' : '账单'}
        action={
          <Button
            color="primary"
            size="small"
            loading={generate.isPending}
            onClick={() => generate.mutate({ data: { leaseId } })}
          >
            <AddOutline />
            {leaseId ? '租约出账' : '生成账单'}
          </Button>
        }
      />
      <section className="bill-overview">
        <div>
          <span>当前待收</span>
          <strong>{money(pending?.pendingAmount ?? 0)}</strong>
          <small>
            {pending?.pendingCount ?? 0} 笔 · 其中{' '}
            {overdue.data?.data.totalCount ?? 0} 笔已逾期
          </small>
        </div>
        <div className="due-stamp">
          <b>{new Date().getDate()}</b>
          <span>
            {new Date().toLocaleDateString('zh-CN', { month: 'long' })}
          </span>
        </div>
      </section>
      {generationResult && (
        <NoticeBar
          color="info"
          content={`出账完成：处理 ${generationResult.leaseCount} 份租约，新增 ${generationResult.billIds.length} 笔账单`}
        />
      )}
      <BillingFailures leaseId={leaseId} />
      <SearchBar
        className="soft-search-bar"
        placeholder="搜索租客或房间"
        value={query}
        onChange={setQuery}
      />
      <Tabs
        className="soft-tabs"
        stretch={false}
        activeKey={tab}
        onChange={updateStatus}
      >
        {['全部', '待收', '逾期', '待核实', '已结清'].map((key) => (
          <Tabs.Tab title={key} key={key} />
        ))}
      </Tabs>
      <div className="list-caption">
        {filtered.length} 笔账单
        <span>{leaseId ? '已按指定租约筛选' : '应收与收款实时同步'}</span>
      </div>
      <ListState
        loading={loading || (Boolean(leaseId) && leaseBills.isLoading)}
        error={leaseId ? leaseBills.error : error}
        onRetry={() => void (leaseId ? leaseBills.refetch() : retry())}
        empty={!filtered.length}
      />
      <section className="bill-list">
        {filtered.map((bill) => (
          <button
            type="button"
            className={`bill-row ${billStatus(bill) === '逾期' ? 'overdue' : ''}`}
            key={bill.id}
            onClick={() => void navigate(`/bills/${bill.id}`)}
          >
            <div className="bill-row-top">
              <div>
                <strong>{bill.lease.tenant.name}</strong>
                <span>
                  {bill.lease.room.apartment.name} · {bill.lease.room.roomNo}
                </span>
              </div>
              <Status>{billStatus(bill)}</Status>
            </div>
            <div className="bill-amount">
              <div>
                <span>
                  {period(bill.billingDate)} ·{' '}
                  {bill.items.map((item) => item.name).join(' + ') ||
                    bill.name ||
                    '周期账单'}
                </span>
                <small>
                  {bill.status === 'PAID'
                    ? `${date(bill.billingDate)} 已结清`
                    : `${date(bill.dueDate)} 到期`}
                </small>
              </div>
              <strong>
                {money(
                  bill.status === 'PAID' ? bill.totalAmount : outstanding(bill),
                )}
              </strong>
            </div>
          </button>
        ))}
      </section>
    </div>
  );
}
