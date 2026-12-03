import {
  CheckOutline,
  CloseOutline,
  CollectMoneyOutline,
} from 'antd-mobile-icons';
import {
  TextArea,
  Input,
  Selector,
  Tabs,
  Button,
  Card,
  InfiniteScroll,
  Dialog,
  Form,
  Toast,
} from 'antd-mobile';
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
import usePopupTarget from '../../hooks/usePopupTarget';
import { amountRule } from '../../lib/amount-rule';
import tabStyles from '../../styles/page-tabs.module.css';
import SheetForm from '../../components/SheetForm';
import ResponsivePopup from '../../components/ResponsivePopup';
import MonthlyExpenseStats from './MonthlyExpenseStats';
import DetailPageLayout from '../../components/DetailPageLayout';
import useCardList from '../../hooks/useCardList';
import AsyncContent from '../../components/AsyncContent';
import EntityPicker from '../../components/EntityPicker';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import { formatMoney, getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ExpenseCard from './ExpenseCard';
import ExpenseDetail from './ExpenseDetail';
import ManualExpensePopup from './ManualExpensePopup';
import { expensePaymentMethods } from './expense-payment-methods';
import cardStyles from '../../styles/card.module.css';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

type ExpenseAction = 'adjust' | 'pay' | 'recover' | null;
const views: Array<{
  key: ExpensesControllerListView;
  title: string;
}> = [
  { key: 'ALL', title: '全部' },
  { key: 'TODO', title: '待处理' },
  { key: 'PAID', title: '已付款' },
  { key: 'VOID', title: '已作废' },
];
/** 应付台账：查看、登记付款、调整及作废。 */
export default function ExpensesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [selected, setSelected] = useState<Expense | null>(null);

  const [action, setAction] = useState<ExpenseAction>(null);

  const paymentRequestId = useRef(crypto.randomUUID());

  const canView = hasPermission(user, 'expense:view');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const requestedView = searchParams.get('view');
  const view = views.find((item) => item.key === requestedView)?.key ?? 'ALL';
  const deepLinkExpenseId = searchParams.get('expenseId');
  const [adjustedExpense, adjustTransition] = usePopupTarget(
    action === 'adjust' && selected,
  );
  const [detailTarget, detailTransition] = usePopupTarget(
    action === null && (selected ?? deepLinkExpenseId),
  );
  const detailExpense = typeof detailTarget === 'string' ? null : detailTarget;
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

  function selectExpense(expense: Expense) {
    if (voidExpense.isPending) return;
    if (deepLinkExpenseId) {
      const next = new URLSearchParams(searchParams);
      next.delete('expenseId');
      setSearchParams(next, { replace: true });
    }
    setSelected(expense);
  }

  if (!canView) {
    return (
      <DetailPageLayout title="应付支出" back="/">
        <Card className={cardStyles.card}>
          <p className={layoutStyles.emptyHint}>
            当前账号没有查看应付记录的权限。
          </p>
        </Card>
      </DetailPageLayout>
    );
  }

  return (
    <DetailPageLayout title="应付支出" back="/">
      <MonthlyExpenseStats apartmentId={apartmentId} />
      <div className={layoutStyles.listContent}>
        <div className={tabStyles.tabGroup}>
          <div className={tabStyles.tabHeading}>
            <h2>支出明细</h2>
            <div className={layoutStyles.inlineActions}>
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
                <Button
                  fill="none"
                  size="small"
                  onClick={() => changeApartment()}
                >
                  <CloseOutline aria-hidden="true" />
                  清除筛选
                </Button>
              )}
            </div>
          </div>
          <Tabs
            className={tabStyles.contentTabs}
            activeKey={view}
            onChange={changeView}
            aria-label="支出状态"
          >
            {views.map(({ key, title }) => (
              <Tabs.Tab
                className={tabStyles.tabItem}
                key={key}
                title={`${title} ${statusCounts.get(key) ?? ''}`.trim()}
              />
            ))}
          </Tabs>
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
                onOpen={() => selectExpense(expense)}
              />
            ))}
          </div>
        </AsyncContent>
        {!!query.data?.data.items.length && (
          <InfiniteScroll
            key={query.listKey}
            hasMore={query.hasNextPage}
            loadMore={query.loadMore}
          />
        )}
      </div>

      {adjustedExpense && (
        <ManualExpensePopup
          {...adjustTransition}
          expense={adjustedExpense}
          onClose={() => openAction(null)}
          onSaved={refresh}
        />
      )}
      <ResponsivePopup
        formLayout
        visible={action === 'pay' || action === 'recover'}
        label={action === 'recover' ? '登记超额追回' : '登记付款'}
        onClose={
          pay.isPending || recover.isPending
            ? undefined
            : () => openAction(null)
        }
      >
        {action === 'pay' && selected && (
          <>
            <p className={popupStyles.popupSubtitle}>
              {selected.payee ??
                selected.masterLease?.landlord?.name ??
                selected.expenseCategory ??
                '应付费用'}
              · 尚待支付
              {formatMoney(selected.totalAmount - selected.paidAmount)}
            </p>
            <SheetForm
              initialValues={{
                amount: (selected.totalAmount - selected.paidAmount).toFixed(2),
                method: ['BANK_TRANSFER'],
              }}
              onFinish={submitPay}
              submitAction={
                <Button
                  size="small"
                  color="primary"
                  type="submit"
                  loading={pay.isPending}
                  disabled={pay.isPending}
                >
                  <CollectMoneyOutline aria-hidden="true" />
                  确认付款
                </Button>
              }
            >
              <Form.Item
                name="amount"
                label="付款金额"
                rules={[amountRule(0.01), { required: true }]}
              >
                <Input
                  className={fieldStyles.fieldInput}

                  inputMode="decimal"
                />
              </Form.Item>
              <Form.Item
                name="method"
                label="付款方式"
                rules={[{ required: true }]}
              >
                <Selector
                  className={fieldStyles.fieldSelector}
                  options={expensePaymentMethods}
                  columns={3}
                />
              </Form.Item>
              <Form.Item name="note" label="备注">
                <TextArea
                  rows={3}
                  showCount
                  className={fieldStyles.fieldTextarea}
                />
              </Form.Item>
            </SheetForm>
          </>
        )}
        {action === 'recover' && selected && (
          <>
            <p className={popupStyles.popupSubtitle}>
              待追回金额
              {formatMoney(selected.paidAmount - selected.totalAmount)}
              。只有服务端标记为待追回的应付可以登记负向付款流水。
            </p>
            <SheetForm
              initialValues={{
                amount: (selected.paidAmount - selected.totalAmount).toFixed(2),
                method: ['BANK_TRANSFER'],
              }}
              onFinish={submitRecovery}
              submitAction={
                <Button
                  size="small"
                  color="primary"
                  type="submit"
                  loading={recover.isPending}
                  disabled={recover.isPending}
                >
                  <CheckOutline aria-hidden="true" />
                  确认追回
                </Button>
              }
            >
              <Form.Item
                name="amount"
                label="实际追回金额"
                rules={[
                  amountRule(
                    0.01,
                    Number(
                      (selected.paidAmount - selected.totalAmount).toFixed(2),
                    ),
                  ),
                  { required: true },
                ]}
              >
                <Input
                  className={fieldStyles.fieldInput}

                  inputMode="decimal"
                />
              </Form.Item>
              <Form.Item
                name="method"
                label="追回方式"
                rules={[{ required: true }]}
              >
                <Selector
                  className={fieldStyles.fieldSelector}
                  options={expensePaymentMethods}
                  columns={3}
                />
              </Form.Item>
              <Form.Item name="note" label="备注">
                <TextArea
                  rows={3}
                  showCount
                  className={fieldStyles.fieldTextarea}
                />
              </Form.Item>
            </SheetForm>
          </>
        )}
      </ResponsivePopup>

      {detailTarget && (
        <ResponsivePopup
          {...detailTransition}
          detail
          label="应付详情"
          onClose={clearExpenseSelection}
        >
          <div className={popupStyles.formPopup}>
            <AsyncContent
              loading={!detailExpense && deepLinkExpense.isLoading}
              error={!detailExpense && deepLinkExpense.error}
              empty={!detailExpense}
              onRetry={() => void deepLinkExpense.refetch()}
            >
              {detailExpense && (
                <ExpenseDetail
                  key={detailExpense.id}
                  expense={detailExpense}
                  onAdjust={() => openAction('adjust', detailExpense)}
                  onAction={(nextAction) =>
                    openAction(nextAction, detailExpense)
                  }
                  onVoid={() => void confirmVoid(detailExpense)}
                />
              )}
            </AsyncContent>
          </div>
        </ResponsivePopup>
      )}
    </DetailPageLayout>
  );
}
