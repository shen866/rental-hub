import { NoticeBar, SearchBar, Tabs, Toast } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useBillsControllerGenerate,
  useBillsControllerList,
  type GenerateBillsResultDto,
} from '@rental-hub/api-client';
import { ListState } from '../../components/UI';
import HeaderIconButton from '../../components/HeaderIconButton';
import { useHeaderAction } from '../../components/AppHeaderContext';
import {
  billStatus,
  outstanding,
  useRentalData,
} from '../../data/RentalDataContext';
import { errorMessage, money, period } from '../../lib/format';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { useUrlParam } from '../../hooks/useUrlParam';
import { useServerPagination } from '../../hooks/useServerPagination';
import Pager from '../../components/Pager';
import { currentMonthBills } from '../home/homeModel';
import BillingFailures from './BillingFailures';
import BillDetailPopup from './BillDetailPopup';
import BillListItem from './BillListItem';

const tabs = ['全部', '待收', '逾期', '待核实', '已结清'];

/** 账单页展示本月实收汇总，并保留服务端筛选、分页和批量出账。 */
export default function BillsPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useUrlParam('keyword');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [generationResult, setGenerationResult] =
    useState<GenerateBillsResultDto | null>(null);
  const { bills: allBills, refresh } = useRentalData();
  const { page, pageSize, setPage } = useServerPagination();
  const leaseId = params.get('lease') ?? undefined;
  const apartmentId = params.get('apartmentId') ?? undefined;
  const tab = params.get('status') ?? '全部';
  const billsQuery = useBillsControllerList({
    leaseId,
    apartmentId,
    page,
    pageSize,
    keyword: query || undefined,
    status:
      tab === '待收'
        ? 'UNPAID'
        : tab === '待核实'
          ? 'UNVERIFIED'
          : tab === '已结清'
            ? 'PAID'
            : undefined,
    overdue: tab === '逾期' ? true : undefined,
  });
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
  const can = usePermission();
  const headerAction = useMemo(
    () =>
      can(PERMISSIONS.billManage) && !apartmentId ? (
        <HeaderIconButton
          label={leaseId ? '租约出账' : '生成账单'}
          icon={<AddOutline />}
          loading={generate.isPending}
          onClick={() => generate.mutate({ data: { leaseId } })}
        />
      ) : null,
    [apartmentId, can, generate.isPending, generate.mutate, leaseId],
  );
  useHeaderAction(headerAction);
  const filtered = billsQuery.data?.data.items ?? [];
  const contextBills = apartmentId
    ? allBills.filter((bill) => bill.lease.room.apartmentId === apartmentId)
    : allBills;
  const monthlyBills = currentMonthBills(contextBills);
  const receivable = monthlyBills.reduce(
    (total, bill) => total + bill.confirmedAmount,
    0,
  );
  const received = monthlyBills.reduce(
    (total, bill) => total + bill.paidAmount,
    0,
  );
  const pendingAmount = monthlyBills.reduce(
    (total, bill) => total + outstanding(bill),
    0,
  );
  const overdueAmount = monthlyBills
    .filter((bill) => billStatus(bill) === '逾期')
    .reduce((total, bill) => total + outstanding(bill), 0);
  const updateStatus = (status: string) => {
    const next = new URLSearchParams(params);
    if (status === '全部') next.delete('status');
    else next.set('status', status);
    setPage(1);
    setParams(next);
  };
  const countFor = (key: string) =>
    key === '全部'
      ? contextBills.length
      : contextBills.filter((bill) => billStatus(bill) === key).length;

  return (
    <div className="page standard-page bills-page">
      <section className="bill-summary-hero">
        <span>{period(new Date().toISOString())}应收</span>
        <strong>{money(receivable)}</strong>
        <div>
          <span>
            <small>已收</small>
            <b>{money(received)}</b>
          </span>
          <span>
            <small>待支付</small>
            <b>{money(pendingAmount)}</b>
          </span>
          <span>
            <small>已逾期</small>
            <b className="bill-overdue-value">{money(overdueAmount)}</b>
          </span>
          <span>
            <small>收缴率</small>
            <b>{receivable ? Math.round((received / receivable) * 100) : 0}%</b>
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
      <Tabs
        className="filter-tabs"
        stretch={false}
        activeKey={tab}
        onChange={updateStatus}
      >
        {tabs.map((key) => (
          <Tabs.Tab
            title={
              <span>
                {key} <small>{countFor(key)}</small>
              </span>
            }
            key={key}
          />
        ))}
      </Tabs>
      <div className="bill-search-row">
        <SearchBar
          className="soft-search-bar"
          placeholder="搜索房号 / 租客"
          value={query}
          onChange={setQuery}
        />
      </div>
      <div className="list-caption">
        共 {billsQuery.data?.data.total ?? filtered.length} 笔账单
        <span>
          {leaseId
            ? '已按指定租约筛选'
            : apartmentId
              ? '已按指定公寓筛选'
              : '本月账款实时汇总'}
        </span>
      </div>
      <ListState
        loading={billsQuery.isLoading}
        error={billsQuery.error}
        onRetry={() => void billsQuery.refetch()}
        empty={!filtered.length}
      />
      <section className="bill-list" aria-label="账单列表">
        {filtered.map((bill) => (
          <BillListItem
            key={bill.id}
            bill={bill}
            onClick={() => setDetailId(bill.id)}
          />
        ))}
      </section>
      <Pager
        page={page}
        pageSize={pageSize}
        total={billsQuery.data?.data.total ?? 0}
        onChange={setPage}
      />
      <BillDetailPopup billId={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}
