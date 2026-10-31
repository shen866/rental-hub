import { Button, Input, Selector, Tabs, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useDisbursementsControllerList,
  useDisbursementsControllerReverse,
  usePaymentsControllerList,
  usePaymentsControllerReverse,
  type Disbursement,
  type Payment,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import Pager from '../../components/Pager';
import { ListState, Metric, SectionTitle } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { useServerPagination } from '../../hooks/useServerPagination';
import { useUrlParam } from '../../hooks/useUrlParam';
import { date, errorMessage, money } from '../../lib/format';
import ModuleLayout from './ModuleLayout';

type Flow = Payment | Disbursement;

/** 提供可分页筛选的收支流水，并通过负向流水撤销而非删除原记录。 */
export default function FinancePage() {
  const [tab, setTab] = useUrlParam('flow', '收款记录');
  const [method, setMethod] = useUrlParam('method');
  const [paidFrom, setPaidFrom] = useUrlParam('paidFrom');
  const [paidTo, setPaidTo] = useUrlParam('paidTo');
  const [reverseTarget, setReverseTarget] = useState<Flow | null>(null);
  const { page, pageSize, setPage, resetPage } = useServerPagination();
  const { overview, pending, refresh } = useRentalData();
  const filters = {
    page,
    pageSize,
    method: method as 'WECHAT' | undefined,
    paidFrom: paidFrom || undefined,
    paidTo: paidTo || undefined,
  };
  const payments = usePaymentsControllerList(filters, {
    query: { enabled: tab === '收款记录' },
  });
  const disbursements = useDisbursementsControllerList(filters, {
    query: { enabled: tab === '付款记录' },
  });
  const active = tab === '收款记录' ? payments : disbursements;
  const items = (active.data?.data.items ?? []) as Flow[];
  const paymentReverse = usePaymentsControllerReverse({
    mutation: {
      onSuccess() {
        Toast.show('收款已撤销');
        setReverseTarget(null);
        void payments.refetch();
        void refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const disbursementReverse = useDisbursementsControllerReverse({
    mutation: {
      onSuccess() {
        Toast.show('付款已撤销');
        setReverseTarget(null);
        void disbursements.refetch();
        void refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const subject = (item: Flow) =>
    'expense' in item
      ? `${item.expense.apartment?.name ?? '经营支出'} · ${item.expense.payee ?? item.expense.masterLease?.landlord.name ?? ''}`
      : `${item.lease.tenant.name} · ${item.lease.room.apartment.name} ${item.lease.room.roomNo}`;
  return (
    <ModuleLayout>
      <div className="finance-metrics">
        <Metric label="本月应收" value={money(overview?.receivable ?? 0)} />
        <Metric
          label="预期应收"
          value={money(overview?.expectedReceivable ?? 0)}
        />
        <Metric label="本月应付" value={money(overview?.payable ?? 0)} />
        <Metric label="本月毛利" value={money(overview?.grossProfit ?? 0)} />
        <Metric
          label="管理费收入"
          value={money(overview?.managementFee ?? 0)}
        />
        <Metric label="当前待收" value={money(pending?.pendingAmount ?? 0)} />
        <Metric label="空置成本" value={money(overview?.vacancyCost ?? 0)} />
        <Metric label="单元空置日" value={overview?.vacancyDays ?? 0} />
      </div>
      <SectionTitle title="现金流水" />
      <Tabs
        className="soft-tabs"
        activeKey={tab}
        onChange={(key) => {
          setTab(key);
          resetPage();
        }}
      >
        <Tabs.Tab title="收款记录" key="收款记录" />
        <Tabs.Tab title="付款记录" key="付款记录" />
      </Tabs>
      <Selector
        options={[
          { label: '全部方式', value: '' },
          { label: '微信', value: 'WECHAT' },
          { label: '支付宝', value: 'ALIPAY' },
          { label: '银行转账', value: 'BANK_TRANSFER' },
          { label: '现金', value: 'CASH' },
        ]}
        value={[method]}
        onChange={(value) => {
          setMethod(value[0] ?? '');
          resetPage();
        }}
      />
      <div className="reading-input">
        <Input
          type="date"
          value={paidFrom}
          onChange={(value) => {
            setPaidFrom(value);
            resetPage();
          }}
          placeholder="开始日期"
        />
        <Input
          type="date"
          value={paidTo}
          onChange={(value) => {
            setPaidTo(value);
            resetPage();
          }}
          placeholder="结束日期"
        />
      </div>
      <ListState
        loading={active.isLoading}
        error={active.error}
        onRetry={() => void active.refetch()}
        empty={!items.length}
        emptyText="没有符合条件的流水"
      />
      <section className="ledger-list">
        {items.map((item) => (
          <div className="ledger-row" key={item.id}>
            <div>
              <i
                className={tab === '收款记录' ? 'income-dot' : 'expense-dot'}
              />
              <span>
                {subject(item)}
                <small>
                  {date(item.paidAt)} · {item.method} ·{' '}
                  {item.reversedAt
                    ? '已撤销'
                    : item.reversalOfId
                      ? '撤销流水'
                      : item.note || '正常'}{' '}
                  · {item.id.slice(0, 8)}
                </small>
              </span>
            </div>
            <b>
              {(tab === '收款记录' ? item.amount >= 0 : item.amount <= 0)
                ? '+'
                : '−'}{' '}
              {money(Math.abs(item.amount))}
            </b>
            <Can
              permission={
                tab === '收款记录'
                  ? PERMISSIONS.billManage
                  : PERMISSIONS.expenseManage
              }
            >
              {item.amount > 0 && !item.reversedAt && !item.reversalOfId && (
                <Button
                  size="mini"
                  color="danger"
                  fill="none"
                  onClick={() => setReverseTarget(item)}
                >
                  撤销
                </Button>
              )}
            </Can>
          </div>
        ))}
      </section>
      <Pager
        page={page}
        pageSize={pageSize}
        total={active.data?.data.total ?? 0}
        onChange={setPage}
      />
      <ConfirmSheet
        open={!!reverseTarget}
        title={`撤销${tab === '收款记录' ? '收款' : '付款'}流水`}
        description={
          reverseTarget
            ? `${subject(reverseTarget)}，${money(reverseTarget.amount)}。撤销会生成等额负向流水并保留原记录。`
            : ''
        }
        reasonRequired
        loading={paymentReverse.isPending || disbursementReverse.isPending}
        onClose={() => setReverseTarget(null)}
        onConfirm={(note) => {
          if (!reverseTarget) return;
          if (tab === '收款记录')
            paymentReverse.mutate({
              id: reverseTarget.id,
              data: { note: note ?? '' },
            });
          else
            disbursementReverse.mutate({
              id: reverseTarget.id,
              data: { note: note ?? '' },
            });
        }}
      />
    </ModuleLayout>
  );
}
