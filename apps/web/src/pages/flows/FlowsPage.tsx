import { businessToday } from '../../lib/format';
import useApartmentSwitch from '../../auth/useApartmentSwitch';
import usePageState from '../../hooks/usePageState';
import Form from '../../components/Form';
import usePopupTarget from '../../hooks/usePopupTarget';
import CompactTaskOverlay from '../../components/CompactTaskOverlay';
import { UndoOutline } from 'antd-mobile-icons';
import {
  Button,
  TextArea,
  Tabs,
  Card,
  InfiniteScroll,
  Dialog,
  Toast,
} from 'antd-mobile';
import { useSearchParams } from 'react-router-dom';
import { Fragment, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  invalidateBillQueries,
  useDisbursementsControllerReverse,
  usePaymentsControllerReverse,
  type Disbursement,
  type Payment,
} from '@rental-hub/api-client';

import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import {
  getErrorMessage,
  formatDateTime,
  formatDate,
  formatMoney,
} from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import FlowFilterPanel, { type FlowFilters } from './FlowFilterPanel';
import useDesktopLayout from '../../hooks/useDesktopLayout';

import FlowRecord from './FlowRecord';
import useFlowList, { type FlowKind } from './useFlowList';

/** 查询收支流水并对允许的流水执行整笔冲正。 */
export default function FlowsPage() {
  const { hasPendingPayment, switchApartment } = useApartmentSwitch();
  const desktop = useDesktopLayout();
  const { user, apartment } = useAuth();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();

  const [tab, setTab] = usePageState('tab', () => params.get('tab') ?? 'all');
  const [filters, setFilters] = usePageState<FlowFilters>('filters', () => ({
    apartmentId:
      !apartment && hasPermission(user, 'apartment:view')
        ? params.get('apartmentId') || undefined
        : undefined,
  }));
  const [target, setTarget] = useState<Payment | Disbursement | null>(null);
  const [reverseTarget, reverseTransition] = usePopupTarget(target);

  const canViewPayments = hasPermission(user, 'bill:view');
  const canViewDisbursements = hasPermission(user, 'expense:view');

  const kind: FlowKind | undefined =
    (tab === 'payments' && canViewPayments) ||
    (tab === 'disbursements' && canViewDisbursements)
      ? tab
      : undefined;

  const today = businessToday();
  const monthStart = today.slice(0, 7) + '-01';
  const currentRange = filters.paidTo === today ? filters.paidFrom : undefined;
  const filtered = !!kind || Object.values(filters).some(Boolean);
  const list = useFlowList(
    filters,
    kind,
    canViewPayments,
    canViewDisbursements,
  );

  const reversePayment = usePaymentsControllerReverse({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '收款记录已撤销' });
        setTarget(null);
        await invalidateBillQueries(queryClient, 'payment');
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const reverseDisbursement = useDisbursementsControllerReverse({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '付款记录已撤销' });
        setTarget(null);
        await queryClient.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });

  const canReversePayments = hasPermission(user, 'payment:refund');
  const canReverseDisbursements = hasPermission(user, 'disbursement:correct');
  const pending = reversePayment.isPending || reverseDisbursement.isPending;

  const submit = (values: { note: string }) => {
    if (!target) return;
    if ('lease' in target) {
      reversePayment.mutate({ id: target.id, data: values });
    } else {
      reverseDisbursement.mutate({ id: target.id, data: values });
    }
  };

  const records = list.items.map((item, index) => {
    const previous = list.items[index - 1];
    const date = formatDate(item.paidAt);
    return (
      <Fragment
        key={`${'lease' in item ? 'payments' : 'disbursements'}:${item.id}`}
      >
        {!desktop && (!previous || date !== formatDate(previous.paidAt)) && (
          <h3
            className="scope-flow-record-day-heading flex items-center gap-2 [margin:var(--space-16)_0_var(--space-8)]
            text-muted text-ui-meta first:mt-0.5 [&::after]:content-[''] [&::after]:h-0.25 [&::after]:bg-line
            [&::after]:flex-1"
          >
            <time dateTime={date}>{date}</time>
          </h3>
        )}
        <FlowRecord
          item={item}
          desktop={desktop}
          canReverse={
            'lease' in item ? canReversePayments : canReverseDisbursements
          }
          onReverse={() => setTarget(item)}
        />
      </Fragment>
    );
  });
  if (!canViewPayments && !canViewDisbursements) {
    return (
      <DetailPageLayout inShell title="收支流水" back="/more">
        <Card className="card-frame">
          <p className="supporting-text">当前账号没有查看资金流水的权限。</p>
        </Card>
      </DetailPageLayout>
    );
  }

  return (
    <DetailPageLayout inShell title="收支流水" back="/more">
      <div className="flex flex-col gap-3">
        {apartment && hasPendingPayment && (
          <Card className="card-frame" title="上笔收付款结果待核对">
            <p className="break-all">
              请核对「{apartment.name} · {apartment.address}
              」的交易记录。确认结果前请勿重复收付。
            </p>
            <Button
              className="mt-2"
              size="small"
              disabled={list.loading || !!list.error}
              onClick={() => void switchApartment()}
            >
              核对后重新进入公寓
            </Button>
          </Card>
        )}
        <div
          className={
            desktop && !apartment
              ? 'flex flex-col gap-2 [&>div:first-child]:flex [&>div:first-child]:items-baseline [&>div:first-child]:gap-2'
              : 'flex items-center justify-between gap-3 [&>div]:flex [&>div]:items-baseline [&>div]:gap-2'
          }
        >
          <div>
            <h2>{desktop ? '流水明细' : '交易记录'}</h2>
            {!list.loading && !list.error && (
              <span className="metric-label">共 {list.total} 笔</span>
            )}
          </div>
          <FlowFilterPanel filters={filters} onApply={setFilters} />
        </div>
        {apartment && (
          <div className="flex flex-wrap items-center gap-2">
            {[
              { label: '今日', from: today },
              ...(today === monthStart
                ? []
                : [{ label: '本月至今', from: monthStart }]),
            ].map(({ label, from }) => (
              <Button
                key={label}
                size="small"
                aria-pressed={currentRange === from}
                color={currentRange === from ? 'primary' : 'default'}
                onClick={() =>
                  setFilters({ ...filters, paidFrom: from, paidTo: today })
                }
              >
                {label}
              </Button>
            ))}
            {(filters.paidFrom || filters.paidTo) && (
              <Button
                size="small"
                fill="none"
                className="brand-foreground"
                color="primary"
                aria-label="清除日期范围"
                onClick={() =>
                  setFilters({
                    ...filters,
                    paidFrom: undefined,
                    paidTo: undefined,
                  })
                }
              >
                {filters.paidFrom ?? '不限'} 至 {filters.paidTo ?? '不限'} ×
              </Button>
            )}
          </div>
        )}
        {canViewPayments && canViewDisbursements && (
          <Tabs
            activeLineMode="fixed"
            className="content-tabs"
            activeKey={kind ?? 'all'}
            aria-label="收支类型"
            onChange={setTab}
          >
            <Tabs.Tab className="tab-item" key="all" title="全部收支" />
            <Tabs.Tab className="tab-item" key="payments" title="收款" />
            <Tabs.Tab className="tab-item" key="disbursements" title="付款" />
          </Tabs>
        )}
        <AsyncContent
          loading={list.loading}
          error={list.error}
          empty={!list.items.length}
          emptyDescription={filtered ? '没有符合条件的流水' : '暂无收支流水'}
          emptyHint={
            filtered ? undefined : '完成收款或付款后，可在这里核对交易记录'
          }
          onClear={
            filtered
              ? () => {
                  setFilters({});
                  setTab('all');
                }
              : undefined
          }
          onRetry={() => void list.refetch()}
        >
          {desktop ? (
            <div className="bg-surface border border-solid border-line rounded-ui-card overflow-auto">
              <table
                className="continuous-list continuous-list-table w-full [border-collapse:separate] [border-spacing:0] text-left [&_caption]:absolute
                [&_caption]:[clip-path:inset(50%)] [&_caption]:w-0.25 [&_caption]:h-0.25
                [&_caption]:overflow-hidden [&_th]:[border-bottom:var(--list-divider)]
                [&_th]:text-ui-meta
                [&_th]:bg-page [&_th]:text-muted [&_td:nth-child(4)]:text-right
                [&_td:nth-child(4)]:whitespace-nowrap [&_th:nth-child(4)]:text-right
                [&_th:nth-child(4)]:whitespace-nowrap [&_small]:block [&_small]:text-muted [&_small]:mt-1
                [&_tbody_tr:focus-within]:[background:var(--adm-color-fill-content)]
                [&_tbody_tr:hover]:[background:var(--adm-color-fill-content)]"
              >
                <caption>收支流水明细</caption>
                <thead>
                  <tr>
                    {['收支类型', '关联业务', '支付时间', '金额'].map(
                      (label) => (
                        <th key={label} scope="col">
                          {label}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>{records}</tbody>
              </table>
            </div>
          ) : (
            <div className="continuous-list">{records}</div>
          )}
        </AsyncContent>
        {!list.loading && !list.error && list.items.length > 0 && (
          <InfiniteScroll
            key={list.loader.listKey}
            hasMore={list.loader.hasNextPage}
            loadMore={list.loader.loadMore}
          />
        )}
      </div>
      {reverseTarget && (
        <CompactTaskOverlay
          {...reverseTransition}
          label="撤销记录"
          onClose={() => setTarget(null)}
        >
          <p className="supporting-text form-hint">
            将撤销 {formatDateTime(reverseTarget.paidAt)} 的
            {'lease' in reverseTarget ? '收款' : '付款'}{' '}
            {formatMoney(reverseTarget.amount)}
            。系统会保留原记录，并新增一笔同金额的负数记录来抵消它。
          </p>
          <Form
            onFinish={(values: { note: string }) => {
              void Dialog.confirm({
                content: '确定撤销整笔记录？',
                confirmText: '撤销记录',
              }).then((confirmed) => {
                if (confirmed) submit(values);
              });
            }}
            footer={
              <Form.Submit
                size="small"
                color="danger"

                loading={pending}
                disabled={pending}
              >
                <UndoOutline aria-hidden="true" />
                确认撤销
              </Form.Submit>
            }
          >
            <Form.Item
              name="note"
              label="撤销原因"
              rules={[{ required: true }, { max: 200 }]}
            >
              <TextArea
                rows={3}
                showCount
                className="field-textarea"
                placeholder="请填写原因"
              />
            </Form.Item>
          </Form>
        </CompactTaskOverlay>
      )}
    </DetailPageLayout>
  );
}
