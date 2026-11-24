import ActionButton from '../components/ActionButton';
import {
  AddOutline,
  CheckOutline,
  CloseOutline,
  CollectMoneyOutline,
} from 'antd-mobile-icons';
import FinanceSummaryAction from '../components/FinanceSummaryAction';
import ModuleHeader from '../components/ModuleHeader';
import useCardList from '../hooks/useCardList';
import CardListLoader from '../components/CardListLoader';
import { Dialog, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../components/FieldControls';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerGetById,
  expensesControllerList,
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
import PickerField from '../components/PickerField';
import ExpenseCard from './expenses/ExpenseCard';
import Section from '../components/Section';
import StatusFilter from '../components/StatusFilter';
import useListStatusCounts from '../hooks/useListStatusCounts';
import { formatMoney, getErrorMessage } from '../lib/format';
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
  key: ExpensesControllerListView;
  title: string;
}> = [
  { key: 'ALL', title: '全部' },
  { key: 'TODO', title: '待处理' },
  { key: 'PAID', title: '已付款' },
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
  const pendingStatus =
    requestedView === 'UNPAID' || requestedView === 'PENDING'
      ? requestedView
      : undefined;
  const activeView = pendingStatus
    ? 'TODO'
    : (views.find((item) => item.key === requestedView)?.key ?? 'ALL');
  const view = pendingStatus ?? activeView;
  const changeView = (nextView: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('view', nextView);
    setSearchParams(next, { replace: true });
  };
  const [action, setAction] = useState<ExpenseAction>(() =>
    searchParams.get('action') === 'manual' && canManage ? 'manual' : null,
  );
  const [selected, setSelected] = useState<Expense | null>(null);
  const deepLinkExpenseId = searchParams.get('expenseId');
  const apartmentId = searchParams.get('apartmentId') || undefined;
  const masterLeaseId = searchParams.get('masterLeaseId') || undefined;
  const changeApartment = (nextId?: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('view', view);
    next.delete('masterLeaseId');
    if (nextId) next.set('apartmentId', nextId);
    else next.delete('apartmentId');
    setSearchParams(next, { replace: true });
  };
  const paymentRequestId = useRef(crypto.randomUUID());
  const query = useCardList(
    expensesControllerList,
    getExpensesControllerListQueryKey,
    {
      ...(pendingStatus ? { status: pendingStatus } : { view: activeView }),
      pageSize: 20,
      apartmentId,
      masterLeaseId,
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
      view: value,
      apartmentId,
      masterLeaseId,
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
      initialApartmentId={apartmentId}
      expense={action === 'adjust' ? (selected ?? undefined) : undefined}
      onClose={() => openAction(null)}
      onSaved={refresh}
    />
  );

  const canCreate = canManage && canViewApartments;
  const createButton = canCreate && (
    <ActionButton
      icon={<AddOutline />}
      size="small"
      color="primary"
      onClick={() => openAction('manual')}
    >
      登记支出
    </ActionButton>
  );

  if (!canView) {
    return (
      <div className={layoutStyles.page}>
        <ModuleHeader module="finance" right={createButton} />
        <Section>
          <p className={layoutStyles.emptyHint}>
            {canCreate
              ? '当前账号可登记支出，但没有查看已有应付记录的权限。'
              : '当前账号没有查看应付记录的权限。'}
          </p>
        </Section>
        {manualExpensePopup}
      </div>
    );
  }

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="finance" right={createButton} />
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.listFilters}>
          <FinanceSummaryAction label="应付汇总">
            <ExpenseSummaryCard apartmentId={apartmentId} />
          </FinanceSummaryAction>
          <StatusFilter
            options={views.map((item) => ({
              value: item.key,
              label: [item.title, statusCounts.get(item.key) || undefined]
                .filter(Boolean)
                .join(' '),
            }))}
            value={activeView}
            onChange={changeView}
          />
          {(activeView === 'TODO' || canViewApartments || masterLeaseId) && (
            <>
              {activeView === 'TODO' && (
                <PickerField
                  title="待处理类型"
                  triggerVariant="text"
                  options={[
                    { value: 'TODO', label: '全部待处理' },
                    { value: 'UNPAID', label: '待付款' },
                    { value: 'PENDING', label: '待补录账单' },
                  ]}
                  value={[view]}
                  onChange={([next]) => changeView(next)}
                />
              )}
              {canViewApartments && (
                <EntityPicker
                  title="筛选公寓"
                  placeholder="全部公寓"
                  triggerVariant="text"
                  clearable
                  options={apartmentOptions}
                  value={apartmentId ? [apartmentId] : []}
                  onChange={([id]) => changeApartment(id)}
                  loading={apartments.isLoading}
                  error={apartments.error}
                  onRetry={() => void apartments.refetch()}
                />
              )}
              {(apartmentId || masterLeaseId) && (
                <ActionButton
                  icon={<CloseOutline />}
                  fill="none"
                  size="small"
                  onClick={() => changeApartment()}
                >
                  清除筛选
                </ActionButton>
              )}
            </>
          )}
        </div>
        <AsyncContent
          loading={query.isLoading}
          error={query.isFetchNextPageError ? null : query.error}
          empty={!expenses.length}
          onRetry={() => void query.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {expenses.map((expense) => (
              <ExpenseCard
                key={expense.id}
                expense={expense}
                onOpen={() => setSelected(expense)}
              />
            ))}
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
                  <ActionButton
                    icon={<CollectMoneyOutline />}
                    block
                    color="primary"
                    type="submit"
                    loading={pay.isPending}
                    disabled={pay.isPending}
                  >
                    确认付款
                  </ActionButton>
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
                  <ActionButton
                    icon={<CheckOutline />}
                    block
                    color="primary"
                    type="submit"
                    loading={recover.isPending}
                    disabled={recover.isPending}
                  >
                    确认追回
                  </ActionButton>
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
                  <ActionButton
                    icon={<CheckOutline />}
                    block
                    color="primary"
                    type="submit"
                    loading={recordUtilityBill.isPending}
                    disabled={recordUtilityBill.isPending}
                  >
                    保存外部账单
                  </ActionButton>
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
              onAction={(nextAction) => openAction(nextAction, selected)}
              onVoid={() => void confirmVoid(selected)}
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
                  onAction={(nextAction) =>
                    openAction(nextAction, linkedExpense)
                  }
                  onVoid={() => void confirmVoid(linkedExpense)}
                />
              )}
            </AsyncContent>
          </div>
        </Popup>
      )}
    </div>
  );
}
