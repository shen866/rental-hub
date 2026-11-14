import { Button, Dialog, Form, Input, Popup, Tabs, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useDisbursementsControllerList,
  useDisbursementsControllerReverse,
  usePaymentsControllerList,
  usePaymentsControllerReverse,
  type Disbursement,
  type Payment,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import Section from '../components/Section';
import { usePageTitle } from '../components/AppHeader';
import { formatDateTime, formatMoney, getErrorMessage } from '../lib/format';
import { paymentMethodLabels } from '../lib/labels';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';

/** 查询收支流水并对允许的流水执行整笔冲正。 */
export default function FlowsPage() {
  usePageTitle('收支流水', '/');
  const { user } = useAuth();
  const canViewPayments = hasPermission(user, 'bill:view');
  const canViewDisbursements = hasPermission(user, 'expense:view');
  const canReversePayments = hasPermission(user, 'bill:manage');
  const canReverseDisbursements = hasPermission(user, 'expense:manage');
  const queryClient = useQueryClient();
  const [tab, setTab] = useState(
    canViewPayments ? 'payments' : 'disbursements',
  );
  const [page, setPage] = useState(1);
  const [method, setMethod] = useState<
    import('@rental-hub/api-client').PaymentsControllerListMethod | undefined
  >();
  const [paidFrom, setPaidFrom] = useState<string>();
  const [paidTo, setPaidTo] = useState<string>();
  const [target, setTarget] = useState<Payment | Disbursement | null>(null);
  const payments = usePaymentsControllerList(
    { method, paidFrom, paidTo, page, pageSize: 20 },
    { query: { enabled: canViewPayments && tab === 'payments' } },
  );
  const disbursements = useDisbursementsControllerList(
    { method, paidFrom, paidTo, page, pageSize: 20 },
    { query: { enabled: canViewDisbursements && tab === 'disbursements' } },
  );
  const active = tab === 'payments' ? payments : disbursements;
  const reversePayment = usePaymentsControllerReverse({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '收款流水已冲正' });
        setTarget(null);
        await queryClient.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const reverseDisbursement = useDisbursementsControllerReverse({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '付款流水已冲正' });
        setTarget(null);
        await queryClient.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const items = (active.data?.data.items ?? []) as (Payment | Disbursement)[];
  const total = active.data?.data.total ?? 0;
  const submit = (values: { note: string }) => {
    if (!target) return;
    if (tab === 'payments') {
      reversePayment.mutate({ id: target.id, data: values });
    } else {
      reverseDisbursement.mutate({ id: target.id, data: values });
    }
  };
  const pending = reversePayment.isPending || reverseDisbursement.isPending;

  if (!canViewPayments && !canViewDisbursements) {
    return (
      <div className="page">
        <Section title="收支流水">
          <p className="empty-hint">当前账号没有查看资金流水的权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      <Section
        title="收支流水"
        extra={<span className="metric-label">共 {total} 笔</span>}
      >
        <Tabs
          activeKey={tab}
          onChange={(key) => {
            setTab(key);
            setPage(1);
          }}
        >
          {canViewPayments && <Tabs.Tab title="收款流水" key="payments" />}
          {canViewDisbursements && (
            <Tabs.Tab title="付款流水" key="disbursements" />
          )}
        </Tabs>
        <div className="record-list">
          <label className="form-field-label" htmlFor="flow-method">
            付款方式
          </label>
          <select
            id="flow-method"
            className="mobile-select"
            value={method ?? ''}
            onChange={(event) => {
              setMethod((event.target.value || undefined) as typeof method);
              setPage(1);
            }}
          >
            <option value="">全部方式</option>
            {Object.entries(paymentMethodLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <div className="inline-actions">
            <label className="date-filter-field">
              <span className="form-field-label">开始日期</span>
              <input
                className="mobile-date-input"
                type="date"
                value={paidFrom ?? ''}
                onChange={(event) => {
                  const value = event.target.value || undefined;
                  setPaidFrom(value);
                  if (value && paidTo && paidTo < value) setPaidTo(undefined);
                  setPage(1);
                }}
              />
            </label>
            <label className="date-filter-field">
              <span className="form-field-label">结束日期</span>
              <input
                className="mobile-date-input"
                type="date"
                value={paidTo ?? ''}
                min={paidFrom}
                onChange={(event) => {
                  setPaidTo(event.target.value || undefined);
                  setPage(1);
                }}
              />
            </label>
          </div>
          {(method || paidFrom || paidTo) && (
            <Button
              size="small"
              fill="none"
              onClick={() => {
                setMethod(undefined);
                setPaidFrom(undefined);
                setPaidTo(undefined);
                setPage(1);
              }}
            >
              清除筛选
            </Button>
          )}
        </div>
        <AsyncContent
          loading={active.isLoading}
          error={active.error}
          empty={!items.length}
          onRetry={() => void active.refetch()}
        >
          <div className="record-list">
            {items.map((item) => {
              const isPayment = 'lease' in item;
              const subject = isPayment
                ? `${item.lease.room?.apartment?.name ?? ''} ${item.lease.room?.roomNo ?? ''} · ${item.lease.tenant?.name ?? ''}`
                : `${item.expense.masterLease?.apartment?.name ?? ''} · ${item.expense.expenseCategory ?? item.expense.payee ?? '应付费用'}`;
              return (
                <article className="record-row" key={item.id}>
                  <div className="record-row-main">
                    <div>
                      <div className="record-row-title">{subject}</div>
                      <div className="record-row-description">
                        {isPayment ? '收款' : '付款'} ·{' '}
                        {formatDateTime(item.paidAt)}
                      </div>
                    </div>
                    <strong className="record-row-amount">
                      {formatMoney(item.amount)}
                    </strong>
                  </div>
                  <div className="record-row-description">
                    {paymentMethodLabels[item.method] ?? item.method}
                    {item.note ? ` · ${item.note}` : ''}
                    {item.reversedAt
                      ? ` · 已于 ${formatDateTime(item.reversedAt)} 冲正`
                      : ''}
                  </div>
                  {!item.reversedAt &&
                    !item.reversalOfId &&
                    item.amount > 0 &&
                    (isPayment
                      ? canReversePayments
                      : canReverseDisbursements) && (
                      <Button
                        size="small"
                        color="danger"
                        fill="outline"
                        onClick={() => setTarget(item)}
                      >
                        冲正流水
                      </Button>
                    )}
                </article>
              );
            })}
          </div>
        </AsyncContent>
        <div className="inline-actions">
          <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
            上一页
          </Button>
          <span className="metric-label">第 {page} 页</span>
          <Button
            disabled={page * 20 >= total}
            onClick={() => setPage(page + 1)}
          >
            下一页
          </Button>
        </div>
      </Section>
      {target && (
        <Popup
          visible
          onClose={() => setTarget(null)}
          onMaskClick={() => setTarget(null)}
          showCloseButton
          bodyClassName="bottom-sheet-body"
          destroyOnClose
        >
          <div className="form-popup">
            <h2 className="popup-title">冲正流水</h2>
            <p className="popup-subtitle">
              将创建等额负向流水并保留原流水记录，请填写原因。
            </p>
            <Form
              onFinish={(values: { note: string }) => {
                void Dialog.confirm({
                  content: '确认对该笔流水执行整笔冲正？',
                }).then((confirmed) => {
                  if (confirmed) submit(values);
                });
              }}
              footer={
                <Button
                  block
                  color="danger"
                  type="submit"
                  loading={pending}
                  disabled={pending}
                >
                  确认冲正
                </Button>
              }
            >
              <Form.Item
                name="note"
                label="冲正原因"
                rules={[{ required: true }, { max: 200 }]}
              >
                <Input placeholder="请填写原因" />
              </Form.Item>
            </Form>
          </div>
        </Popup>
      )}
    </div>
  );
}
