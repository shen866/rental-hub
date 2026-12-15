import usePageState from '../../hooks/usePageState';
import { CheckOutline, CollectMoneyOutline } from 'antd-mobile-icons';
import {
  Button,
  TextArea,
  Input,
  Tabs,
  Card,
  InfiniteScroll,
  Dialog,
  Toast,
} from 'antd-mobile';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  useExpensesControllerGetById,
  expensesControllerList,
  getExpensesControllerListQueryKey,
  useExpensesControllerPay,
  useExpensesControllerRecover,
  useExpensesControllerVoid,
  type Expense,
  type ExpensesControllerListView,
} from '@rental-hub/api-client';
import Selector from '../../components/Selector';
import Form from '../../components/Form';
import usePopupTarget from '../../hooks/usePopupTarget';
import { amountRule } from '../../lib/amount-rule';

import CompactTaskOverlay from '../../components/CompactTaskOverlay';
import RecordDetailOverlay from '../../components/RecordDetailOverlay';
import MonthlyExpenseStats from './MonthlyExpenseStats';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import useCardList from '../../hooks/useCardList';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import ApartmentPicker from '../apartments/ApartmentPicker';
import useListStatusCounts from '../../hooks/useListStatusCounts';
import { formatMoney, getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ExpenseCard from './ExpenseCard';
import ExpenseDetail from './detail/ExpenseDetail';
import ManualExpensePopup from './ManualExpensePopup';
import { expensePaymentMethods } from './expense-payment-methods';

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
  const [searchParams] = useSearchParams();
  const { user, apartment } = useAuth();
  const queryClient = useQueryClient();

  const [creating, setCreating] = useState(false);
  const [createVisible, createTransition] = usePopupTarget(creating);
  const [selected, setSelected] = useState<Expense | null>(null);
  const [action, setAction] = useState<ExpenseAction>(null);
  const [view, setView] = usePageState(
    'view',
    () =>
      views.find(({ key }) => key === searchParams.get('view'))?.key ?? 'ALL',
  );
  const [deepLinkExpenseId, setDeepLinkExpenseId] = useState(
    () => searchParams.get('expenseId') || null,
  );
  const [apartmentId, setApartmentId] = usePageState('apartmentId', () =>
    apartment ? undefined : searchParams.get('apartmentId') || undefined,
  );
  const [masterLeaseId, setMasterLeaseId] = usePageState(
    'masterLeaseId',
    () => searchParams.get('masterLeaseId') || undefined,
  );
  const paymentRequestId = useRef(crypto.randomUUID());

  const canView = hasPermission(user, 'expense:view');
  const canViewApartments = !apartment && hasPermission(user, 'apartment:view');
  const [adjustedExpense, adjustTransition] = usePopupTarget(
    action === 'adjust' && selected,
  );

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

  const [detailTarget, detailTransition] = usePopupTarget(
    action === null &&
      (selected ?? deepLinkExpense.data?.data ?? deepLinkExpenseId),
  );
  const detailExpense = typeof detailTarget === 'string' ? null : detailTarget;

  const clearExpenseSelection = () => {
    setSelected(null);
    setDeepLinkExpenseId(null);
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
    setView(views.find(({ key }) => key === nextView)?.key ?? 'ALL');
  };
  const filtered = Boolean(apartmentId || masterLeaseId || view !== 'ALL');
  const changeApartment = (nextId?: string) => {
    setApartmentId(nextId);
    setMasterLeaseId(undefined);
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
    const hasOutstandingPayment =
      expense.paidAmount !== 0 || expense.settlementOffsetAmount !== 0;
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
    setDeepLinkExpenseId(null);
    setSelected(expense);
  }

  function openRelatedExpense(id: string) {
    setSelected(null);
    setDeepLinkExpenseId(id);
  }

  if (!canView) {
    return (
      <DetailPageLayout inShell title="应付支出" back="/dashboard">
        <Card className="card-frame">
          <p className="supporting-text">当前账号没有查看应付记录的权限。</p>
        </Card>
      </DetailPageLayout>
    );
  }

  return (
    <DetailPageLayout inShell title="应付支出" back="/dashboard">
      {createVisible && (
        <ManualExpensePopup
          {...createTransition}
          onClose={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            setView('ALL');
            setMasterLeaseId(undefined);
            await refresh();
            Toast.show('已登记支出');
          }}
        />
      )}
      <MonthlyExpenseStats apartmentId={apartmentId} />
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex-wrap [--section-heading-margin-bottom:0px] section-heading">
            <h2>支出明细</h2>
            {apartment &&
              hasPermission(user, 'expense:manage') &&
              hasPermission(user, 'apartment:view') && (
                <Button
                  color="primary"
                  size="small"
                  onClick={() => setCreating(true)}
                >
                  登记支出
                </Button>
              )}
            {canViewApartments && (
              <ApartmentPicker
                title="筛选公寓"
                triggerVariant="text"
                clearable

                value={apartmentId}
                onChange={(id) => changeApartment(id || undefined)}
              />
            )}
          </div>
          <Tabs
            activeLineMode="fixed"
            className="content-tabs"
            activeKey={view}
            onChange={changeView}
            aria-label="支出状态"
          >
            {views.map(({ key, title }) => (
              <Tabs.Tab
                className="tab-item"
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
          emptyDescription={filtered ? '没有符合条件的支出' : '暂无应付支出'}
          onClear={
            filtered
              ? () => {
                  changeApartment();
                  setView('ALL');
                }
              : undefined
          }
          onRetry={() => void query.refetch()}
        >
          <div className="card-grid">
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
      <CompactTaskOverlay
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
            <p className="supporting-text form-hint">
              {selected.payee ??
                selected.masterLease?.landlord?.name ??
                selected.expenseCategory ??
                '应付费用'}
              · 尚待支付
              {formatMoney(
                selected.totalAmount -
                  selected.paidAmount -
                  selected.settlementOffsetAmount,
              )}
            </p>
            <Form
              initialValues={{
                amount: (
                  selected.totalAmount -
                  selected.paidAmount -
                  selected.settlementOffsetAmount
                ).toFixed(2),
                method: ['BANK_TRANSFER'],
              }}
              onFinish={submitPay}
              footer={
                <Form.Submit
                  size="small"
                  color="primary"

                  loading={pay.isPending}
                  disabled={pay.isPending}
                >
                  <CollectMoneyOutline aria-hidden="true" />
                  确认付款
                </Form.Submit>
              }
            >
              <Form.Item
                name="amount"
                label="付款金额"
                rules={[amountRule(0.01), { required: true }]}
              >
                <Input
                  className="field-input"

                  inputMode="decimal"
                />
              </Form.Item>
              <Form.Item
                name="method"
                label="付款方式"
                rules={[{ required: true }]}
              >
                <Selector
                  className="field-selector"
                  options={expensePaymentMethods}
                  columns={3}
                />
              </Form.Item>
              <Form.Item name="note" label="备注">
                <TextArea rows={3} showCount className="field-textarea" />
              </Form.Item>
            </Form>
          </>
        )}
        {action === 'recover' && selected && (
          <>
            <p className="supporting-text form-hint">
              待追回金额
              {formatMoney(
                selected.paidAmount +
                  selected.settlementOffsetAmount -
                  selected.totalAmount,
              )}
              。只有服务端标记为待追回的应付可以登记负向付款流水。
            </p>
            <Form
              initialValues={{
                amount: (
                  selected.paidAmount +
                  selected.settlementOffsetAmount -
                  selected.totalAmount
                ).toFixed(2),
                method: ['BANK_TRANSFER'],
              }}
              onFinish={submitRecovery}
              footer={
                <Form.Submit
                  size="small"
                  color="primary"

                  loading={recover.isPending}
                  disabled={recover.isPending}
                >
                  <CheckOutline aria-hidden="true" />
                  确认追回
                </Form.Submit>
              }
            >
              <Form.Item
                name="amount"
                label="实际追回金额"
                rules={[
                  amountRule(
                    0.01,
                    Number(
                      (
                        selected.paidAmount +
                        selected.settlementOffsetAmount -
                        selected.totalAmount
                      ).toFixed(2),
                    ),
                  ),
                  { required: true },
                ]}
              >
                <Input
                  className="field-input"

                  inputMode="decimal"
                />
              </Form.Item>
              <Form.Item
                name="method"
                label="追回方式"
                rules={[{ required: true }]}
              >
                <Selector
                  className="field-selector"
                  options={expensePaymentMethods}
                  columns={3}
                />
              </Form.Item>
              <Form.Item name="note" label="备注">
                <TextArea rows={3} showCount className="field-textarea" />
              </Form.Item>
            </Form>
          </>
        )}
      </CompactTaskOverlay>

      {detailTarget && (
        <RecordDetailOverlay
          {...detailTransition}
          label={
            detailExpense && detailExpense.source === 'MANUAL'
              ? '支出详情'
              : '应付详情'
          }
          onClose={clearExpenseSelection}
        >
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
                onAction={(nextAction) => openAction(nextAction, detailExpense)}
                onVoid={() => void confirmVoid(detailExpense)}
                onOpenExpense={openRelatedExpense}
              />
            )}
          </AsyncContent>
        </RecordDetailOverlay>
      )}
    </DetailPageLayout>
  );
}
