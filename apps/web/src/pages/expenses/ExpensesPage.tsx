import GenerateExpensesButton from './GenerateExpensesButton';
import {
  CheckOutline,
  CloseOutline,
  CollectMoneyOutline,
} from 'antd-mobile-icons';
import { Dialog, Form, Popup, Toast } from 'antd-mobile';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerGetById,
  expensesControllerList,
  getExpensesControllerListQueryKey,
  useExpensesControllerPay,
  useExpensesControllerRecover,
  useExpensesControllerVoid,
  type Expense,
  type ExpensesControllerListView,
} from '@rental-hub/api-client';
import ActionButton from '../../components/ActionButton';
import MonthlyFinanceStats from '../ledger/MonthlyFinanceStats';
import FloatingCreateButton from '../../components/FloatingCreateButton';
import ModuleHeader from '../../components/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import CardListLoader from '../../components/CardListLoader';
import { Input, Selector } from '../../components/FieldControls';
import AsyncContent from '../../components/AsyncContent';
import EntityPicker from '../../components/EntityPicker';
import Section from '../../components/Section';
import StatusFilter from '../../components/StatusFilter';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import { formatMoney, getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ExpenseCard from './ExpenseCard';
import ExpenseDetail from './ExpenseDetail';
import ManualExpensePopup from './ManualExpensePopup';
import { expensePaymentMethods } from './expense-payment-methods';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

type ExpenseAction = 'manual' | 'adjust' | 'pay' | 'recover' | null;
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
  const queryClient = useQueryClient();

  const [selected, setSelected] = useState<Expense | null>(null);

  const canManage = hasPermission(user, 'expense:manage');

  const [action, setAction] = useState<ExpenseAction>(() =>
    searchParams.get('action') === 'manual' && canManage ? 'manual' : null,
  );

  const paymentRequestId = useRef(crypto.randomUUID());

  const canView = hasPermission(user, 'expense:view');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const requestedView = searchParams.get('view');
  const view = views.find((item) => item.key === requestedView)?.key ?? 'ALL';
  const deepLinkExpenseId = searchParams.get('expenseId');
  const apartmentId = searchParams.get('apartmentId') || undefined;
  const masterLeaseId = searchParams.get('masterLeaseId') || undefined;

  const query = useCardList(
    expensesControllerList,
    getExpensesControllerListQueryKey,
    {
      view,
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
  const voidExpense = useExpensesControllerVoid({
    mutation: { onSuccess: refresh, onError },
  });
  const recover = useExpensesControllerRecover({
    mutation: { onSuccess: refresh, onError },
  });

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

  const expenses = query.data?.data.items ?? [];
  const canCreate = canManage && canViewApartments;
  const apartmentOptions = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));

  const openAction = (next: ExpenseAction, expense?: Expense) => {
    if (
      next &&
      !hasPermission(
        user,
        {
          manual: 'expense:manage',
          adjust: 'expense:adjust',
          pay: 'disbursement:pay',
          recover: 'disbursement:correct',
        }[next],
      )
    )
      return;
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
  const createButton = canCreate && (
    <FloatingCreateButton onClick={() => openAction('manual')}>
      登记支出
    </FloatingCreateButton>
  );

  const changeView = (nextView: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('view', nextView);
    setSearchParams(next, { replace: true });
  };
  const changeApartment = (nextId?: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('view', view);
    next.delete('masterLeaseId');
    if (nextId) next.set('apartmentId', nextId);
    else next.delete('apartmentId');
    setSearchParams(next, { replace: true });
  };
  /** 登记当前应付单的付款。 */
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
  /** 提交当前费用的回收记录。 */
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
  /** 确认后作废当前费用。 */
  const confirmVoid = async (expense: Expense) => {
    if (!hasPermission(user, 'expense:adjust')) return;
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

  if (!canView) {
    return (
      <div className={layoutStyles.page}>
        <ModuleHeader module="finance" />
        <Section>
          <p className={layoutStyles.emptyHint}>
            {canCreate
              ? '当前账号可登记支出，但没有查看已有应付记录的权限。'
              : '当前账号没有查看应付记录的权限。'}
          </p>
        </Section>
        {createButton}
        {manualExpensePopup}
      </div>
    );
  }

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="finance"
        right={
          <MonthlyFinanceStats kind="expenses" apartmentId={apartmentId} />
        }
      />
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.listFilters}>
          {hasPermission(user, 'expense:manage') && (
            <GenerateExpensesButton masterLeaseId={masterLeaseId} />
          )}
          <StatusFilter
            options={views.map((item) => ({
              value: item.key,
              label: [item.title, statusCounts.get(item.key) || undefined]
                .filter(Boolean)
                .join(' '),
            }))}
            value={view}
            onChange={changeView}
          />
          {(canViewApartments || masterLeaseId) && (
            <>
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

      {createButton}
      {manualExpensePopup}
      <Popup
        visible={action === 'pay' || action === 'recover'}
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
                  onAdjust={() => openAction('adjust', linkedExpense)}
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
