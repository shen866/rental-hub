import ModuleHeader from '../components/ModuleHeader';
import useCardList from '../hooks/useCardList';
import CardListLoader from '../components/CardListLoader';
import { Button, Dialog, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../components/FieldControls';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerGetById,
  expensesControllerList,
  expenseName,
  expenseSourceLabels,
  getExpensesControllerListQueryKey,
  useExpensesControllerPay,
  useExpensesControllerRecordUtilityBill,
  useExpensesControllerRecover,
  useExpensesControllerVoid,
  type Expense,
  type ExpensesControllerListView,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import EntityPicker from '../components/EntityPicker';
import EntityMetrics from '../components/EntityMetrics';
import EntityCard from '../components/EntityCard';
import Section from '../components/Section';
import StatusTag from '../components/StatusTag';
import StatusFilter from '../components/StatusFilter';
import useListStatusCounts from '../hooks/useListStatusCounts';
import { formatDate, formatMoney, getErrorMessage } from '../lib/format';
import { expenseStatusLabels } from '../lib/labels';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import ExpenseSummaryCard from './expenses/ExpenseSummaryCard';
import ExpenseDetail from './expenses/ExpenseDetail';
import ManualExpensePopup from './expenses/ManualExpensePopup';
import { expensePaymentMethods } from './expenses/expense-payment-methods';
import layoutStyles from '../styles/layout.module.css';
import popupStyles from '../styles/popup.module.css';

type ExpenseAction = 'manual' | 'adjust' | 'pay' | 'recover' | 'utility' | null;
const views: Array<{
  key: ExpensesControllerListView | 'UNPAID';
  title: string;
}> = [
  { key: 'TODO', title: '待办' },
  { key: 'UNPAID', title: '待付款' },
  { key: 'ALL', title: '全部' },
  { key: 'PAID', title: '已付' },
  { key: 'VOID', title: '已作废' },
];
/** 应付台账：查看、登记付款、登记经营支出及作废。 */
export default function ExpensesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const canView = hasPermission(user, 'expense:view');
  const canManage = hasPermission(user, 'expense:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const queryClient = useQueryClient();
  const requestedView = searchParams.get('view');
  const view =
    views.find((item) => item.key === requestedView)?.key ??
    (searchParams.has('apartmentId') ? 'ALL' : 'TODO');
  const [action, setAction] = useState<ExpenseAction>(() =>
    searchParams.get('action') === 'manual' && canManage ? 'manual' : null,
  );
  const [selected, setSelected] = useState<Expense | null>(null);
  const deepLinkExpenseId = searchParams.get('expenseId');
  const [apartmentId, setApartmentId] = useState<string[]>(() => {
    const initialId = searchParams.get('apartmentId');
    return initialId ? [initialId] : [];
  });
  const [masterLeaseId, setMasterLeaseId] = useState<string[]>(() => {
    const initialId = searchParams.get('masterLeaseId');
    return initialId ? [initialId] : [];
  });
  const paymentRequestId = useRef(crypto.randomUUID());
  const query = useCardList(
    expensesControllerList,
    getExpensesControllerListQueryKey,
    {
      ...(view === 'UNPAID' ? { status: 'UNPAID' as const } : { view }),
      pageSize: 20,
      apartmentId: apartmentId[0],
      masterLeaseId: masterLeaseId[0],
    },
    { query: { enabled: canView } },
  );
  const deepLinkExpense = useExpensesControllerGetById(
    deepLinkExpenseId ?? '',
    { query: { enabled: canView && Boolean(deepLinkExpenseId) } },
  );
  const linkedExpense = deepLinkExpense.data?.data || null;
  useEffect(() => {
    if (action !== 'manual' || searchParams.get('action') !== 'manual') return;
    const next = new URLSearchParams(searchParams);
    next.delete('action');
    setSearchParams(next, { replace: true });
  }, [action, searchParams, setSearchParams]);
  useEffect(() => {
    if (deepLinkExpenseId && linkedExpense) setSelected(linkedExpense);
  }, [deepLinkExpenseId, linkedExpense]);
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: canViewApartments } },
  );
  const apartmentOptions = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));
  const clearExpenseSelection = () => {
    setSelected(null);
    const next = new URLSearchParams(searchParams);
    next.delete('expenseId');
    setSearchParams(next, { replace: true });
  };
  const refresh = async () => {
    paymentRequestId.current = crypto.randomUUID();
    await queryClient.invalidateQueries();
    setAction(null);
    clearExpenseSelection();
  };
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };
  const pay = useExpensesControllerPay({
    mutation: { onSuccess: refresh, onError },
  });
  const recordUtilityBill = useExpensesControllerRecordUtilityBill({
    mutation: { onSuccess: refresh, onError },
  });
  const voidExpense = useExpensesControllerVoid({
    mutation: { onSuccess: refresh, onError },
  });
  const recover = useExpensesControllerRecover({
    mutation: { onSuccess: refresh, onError },
  });
  const expenses = query.data?.data.items ?? [];
  const statusCounts = useListStatusCounts(
    views.map((item) => item.key),
    (value) => ({
      ...(value === 'UNPAID' ? { status: 'UNPAID' as const } : { view: value }),
      apartmentId: apartmentId[0],
      masterLeaseId: masterLeaseId[0],
    }),
    expensesControllerList,
    getExpensesControllerListQueryKey,
    canView,
  );
  const submitPay = (values: {
    amount: string;
    method: string[];
    note?: string;
  }) => {
    if (!selected) return;
    pay.mutate({
      id: selected.id,
      data: {
        requestId: paymentRequestId.current,
        amount: Number(values.amount),
        method: values
          .method[0] as import('@rental-hub/api-client').RecordDisbursementDtoMethod,
        ...(values.note ? { note: values.note } : {}),
      },
    });
  };
  const submitRecovery = (values: {
    amount: string;
    method: string[];
    note?: string;
  }) => {
    if (!selected || recover.isPending) return;
    recover.mutate({
      id: selected.id,
      data: {
        requestId: paymentRequestId.current,
        amount: Number(values.amount),
        method: values
          .method[0] as import('@rental-hub/api-client').RecordDisbursementDtoMethod,
        ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      },
    });
  };
  const submitUtilityBill = (values: {
    waterAmount: string;
    powerAmount: string;
    note?: string;
  }) => {
    if (!selected) return;
    recordUtilityBill.mutate({
      id: selected.id,
      data: {
        waterAmount: Number(values.waterAmount),
        powerAmount: Number(values.powerAmount),
        ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      },
    });
  };
  const confirmVoid = async (expense: Expense) => {
    if (!canManage) return;
    const hasOutstandingPayment = expense.paidAmount !== 0;
    const zeroPaid = expense.status === 'PAID' && expense.totalAmount === 0;
    const payable = expense.status === 'UNPAID';
    if (!((payable || zeroPaid) && !hasOutstandingPayment)) return;
    if (
      !(await Dialog.confirm({
        content: '确认作废该应付？作废会保留金额和操作记录。',
      }))
    )
      return;
    void voidExpense.mutateAsync({ id: expense.id }).catch(() => undefined);
  };
  const openAction = (next: ExpenseAction, expense?: Expense) => {
    if (next && !canManage) return;
    setSelected(expense ?? null);
    setAction(next);
  };

  const manualExpensePopup = (
    <ManualExpensePopup
      visible={action === 'manual' || action === 'adjust'}
      initialApartmentId={apartmentId[0]}
      expense={action === 'adjust' ? (selected ?? undefined) : undefined}
      onClose={() => openAction(null)}
      onSaved={refresh}
    />
  );

  if (!canView) {
    return (
      <div className={layoutStyles.page}>
        <ModuleHeader module="finance" />
        <Section>
          {canManage && canViewApartments ? (
            <>
              <p className={layoutStyles.emptyHint}>
                当前账号可登记支出，但没有查看已有应付记录的权限。
              </p>
              <Button onClick={() => openAction('manual')}>登记支出</Button>
            </>
          ) : (
            <p className={layoutStyles.emptyHint}>
              当前账号没有查看应付记录的权限。
            </p>
          )}
        </Section>
        {manualExpensePopup}
      </div>
    );
  }

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="finance" />
      <ExpenseSummaryCard apartmentId={apartmentId[0]} />
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageActions}>
          {canManage && canViewApartments && (
            <Button size="small" onClick={() => openAction('manual')}>
              登记支出
            </Button>
          )}
        </div>
        <div className={layoutStyles.filterPanel}>
          <StatusFilter
            options={views.map((item) => ({
              value: item.key,
              label: `${item.title} ${statusCounts.get(item.key) ?? 0}`,
            }))}
            value={view}
            onChange={(key) => {
              const next = new URLSearchParams(searchParams);
              next.set('view', key);
              setSearchParams(next, { replace: true });
            }}
          />
          {(canViewApartments || masterLeaseId.length > 0) && (
            <div className={layoutStyles.filterControls}>
              {canViewApartments && (
                <EntityPicker
                  title="公寓"
                  placeholder="全部公寓"
                  clearable
                  options={apartmentOptions}
                  value={apartmentId}
                  onChange={setApartmentId}
                  loading={apartments.isLoading}
                  error={apartments.error}
                  onRetry={() => void apartments.refetch()}
                />
              )}
              {(apartmentId.length > 0 || masterLeaseId.length > 0) && (
                <Button
                  size="small"
                  onClick={() => {
                    setApartmentId([]);
                    setMasterLeaseId([]);

                    setSearchParams({ view }, { replace: true });
                  }}
                >
                  清除筛选
                </Button>
              )}
            </div>
          )}
        </div>
        <AsyncContent
          loading={query.isLoading}
          error={query.isFetchNextPageError ? null : query.error}
          empty={!expenses.length}
          onRetry={() => void query.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {expenses.map((expense) => {
              const canPay = expense.status === 'UNPAID';
              const canVoidStatus =
                expense.status === 'UNPAID' || expense.status === 'PENDING';
              const canVoid =
                (canVoidStatus ||
                  (expense.status === 'PAID' && expense.totalAmount === 0)) &&
                expense.paidAmount === 0;
              const canRecordUtilityBill =
                expense.status === 'PENDING' &&
                !!expense.masterLeaseId &&
                !!expense.masterLease;
              const origin =
                expense.source === 'MANUAL'
                  ? (expense.payee ?? expenseSourceLabels.MANUAL)
                  : `${expense.masterLease?.apartment?.name ?? expense.apartment?.name ?? '公寓'} · ${expense.masterLease?.landlord?.name ?? '拿房合同'}`;
              const name = expenseName(expense);
              return (
                <EntityCard
                  key={expense.id}
                  title={name}
                  subtitle={`${origin} · ${formatDate(expense.occurredDate ?? expense.billingDate)}`}
                  status={
                    <StatusTag
                      status={expense.status}
                      label={
                        expenseStatusLabels[expense.status] ?? expense.status
                      }
                    />
                  }
                  ariaLabel={`应付 ${name} ${origin} ${formatMoney(expense.totalAmount)}`}
                  opensDialog
                  onClick={() => setSelected(expense)}
                  actions={
                    canManage &&
                    (canPay ||
                      expense.status === 'REFUND_PENDING' ||
                      canRecordUtilityBill ||
                      canVoid) && (
                      <>
                        {canPay && (
                          <Button
                            size="small"
                            color="primary"
                            onClick={() => openAction('pay', expense)}
                          >
                            付款
                          </Button>
                        )}
                        {expense.status === 'REFUND_PENDING' && (
                          <Button
                            size="small"
                            color="primary"
                            onClick={() => openAction('recover', expense)}
                          >
                            登记追回
                          </Button>
                        )}
                        {canRecordUtilityBill && (
                          <Button
                            size="small"
                            color="primary"
                            onClick={() => openAction('utility', expense)}
                          >
                            补录外部水电账单
                          </Button>
                        )}
                        {canVoid && (
                          <Button
                            size="small"
                            color="danger"
                            fill="outline"
                            onClick={() => void confirmVoid(expense)}
                          >
                            作废
                          </Button>
                        )}
                      </>
                    )
                  }
                >
                  <EntityMetrics
                    items={[
                      {
                        label: '应付金额',
                        value: formatMoney(expense.totalAmount),
                      },
                      {
                        label: '已付金额',
                        value: formatMoney(expense.paidAmount),
                      },
                      { label: '应付日期', value: formatDate(expense.dueDate) },
                    ]}
                  />
                </EntityCard>
              );
            })}
          </div>
        </AsyncContent>
        <CardListLoader query={query} />
      </div>

      {manualExpensePopup}
      <Popup
        visible={
          action === 'pay' || action === 'recover' || action === 'utility'
        }
        onClose={() => openAction(null)}
        onMaskClick={() => openAction(null)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        showCloseButton
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>
            {action === 'recover' ? '登记超额追回' : '登记付款'}
          </h2>
          {action === 'pay' && selected && (
            <>
              <p className={popupStyles.popupSubtitle}>
                {selected.payee ??
                  selected.masterLease?.landlord?.name ??
                  selected.expenseCategory ??
                  '应付费用'}{' '}
                · 尚待支付{' '}
                {formatMoney(selected.totalAmount - selected.paidAmount)}
              </p>
              <Form
                initialValues={{
                  amount: String(selected.totalAmount - selected.paidAmount),
                  method: ['BANK_TRANSFER'],
                }}
                onFinish={submitPay}
                footer={
                  <Button
                    block
                    color="primary"
                    type="submit"
                    loading={pay.isPending}
                    disabled={pay.isPending}
                  >
                    确认付款
                  </Button>
                }
              >
                <Form.Item
                  name="amount"
                  label="付款金额"
                  rules={[{ required: true }]}
                >
                  <Input type="number" inputMode="decimal" />
                </Form.Item>
                <Form.Item
                  name="method"
                  label="付款方式"
                  rules={[{ required: true }]}
                >
                  <Selector options={expensePaymentMethods} columns={3} />
                </Form.Item>
                <Form.Item name="note" label="备注">
                  <Input />
                </Form.Item>
              </Form>
            </>
          )}
          {action === 'recover' && selected && (
            <>
              <p className={popupStyles.popupSubtitle}>
                待追回金额{' '}
                {formatMoney(selected.paidAmount - selected.totalAmount)}
                。只有服务端标记为待追回的应付可以登记负向付款流水。
              </p>
              <Form
                initialValues={{
                  amount: String(selected.paidAmount - selected.totalAmount),
                  method: ['BANK_TRANSFER'],
                }}
                onFinish={submitRecovery}
                footer={
                  <Button
                    block
                    color="primary"
                    type="submit"
                    loading={recover.isPending}
                    disabled={recover.isPending}
                  >
                    确认追回
                  </Button>
                }
              >
                <Form.Item
                  name="amount"
                  label="实际追回金额"
                  rules={[{ required: true }]}
                >
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0.01}
                    max={selected.paidAmount - selected.totalAmount}
                  />
                </Form.Item>
                <Form.Item
                  name="method"
                  label="追回方式"
                  rules={[{ required: true }]}
                >
                  <Selector options={expensePaymentMethods} columns={3} />
                </Form.Item>
                <Form.Item name="note" label="备注">
                  <Input />
                </Form.Item>
              </Form>
            </>
          )}
          {action === 'utility' && selected && (
            <>
              <p className={popupStyles.popupSubtitle}>
                按外部账单录入水电金额；总表读数仅用于对账，不会自动计算账单。
              </p>
              <Form
                onFinish={submitUtilityBill}
                footer={
                  <Button
                    block
                    color="primary"
                    type="submit"
                    loading={recordUtilityBill.isPending}
                    disabled={recordUtilityBill.isPending}
                  >
                    保存外部账单
                  </Button>
                }
              >
                <Form.Item
                  name="waterAmount"
                  label="水费金额"
                  rules={[{ required: true }]}
                >
                  <Input type="number" inputMode="decimal" min={0} />
                </Form.Item>
                <Form.Item
                  name="powerAmount"
                  label="电费金额"
                  rules={[{ required: true }]}
                >
                  <Input type="number" inputMode="decimal" min={0} />
                </Form.Item>
                <Form.Item name="note" label="备注">
                  <Input />
                </Form.Item>
              </Form>
            </>
          )}
        </div>
      </Popup>

      {selected && action === null && (
        <Popup
          visible
          onClose={clearExpenseSelection}
          onMaskClick={clearExpenseSelection}
          bodyClassName={`${popupStyles.bottomSheetBody}`}
          showCloseButton
          destroyOnClose
        >
          <div className={popupStyles.formPopup}>
            <ExpenseDetail
              expense={selected}
              canManage={canManage}
              onAdjust={() => openAction('adjust', selected)}
            />
          </div>
        </Popup>
      )}
      {deepLinkExpenseId && !selected && (
        <Popup
          visible
          onClose={clearExpenseSelection}
          onMaskClick={clearExpenseSelection}
          bodyClassName={`${popupStyles.bottomSheetBody}`}
          showCloseButton
          destroyOnClose
        >
          <div className={popupStyles.formPopup}>
            <AsyncContent
              loading={deepLinkExpense.isLoading}
              error={deepLinkExpense.error}
              empty={!linkedExpense}
              onRetry={() => void deepLinkExpense.refetch()}
            >
              {linkedExpense && (
                <ExpenseDetail
                  expense={linkedExpense}
                  canManage={canManage}
                  onAdjust={() => setSelected(linkedExpense)}
                />
              )}
            </AsyncContent>
          </div>
        </Popup>
      )}
    </div>
  );
}
