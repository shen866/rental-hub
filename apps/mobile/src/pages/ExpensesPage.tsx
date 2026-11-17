import ModuleHeader from '../components/ModuleHeader';
import useCardList from '../hooks/useCardList';
import CardListLoader from '../components/CardListLoader';
import { Button, Dialog, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector, Tabs } from '../components/FieldControls';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerCreateManual,
  useExpensesControllerAdjustManual,
  useExpensesControllerGetById,
  expensesControllerList,
  getExpensesControllerListQueryKey,
  useExpensesControllerPay,
  useExpensesControllerRecordUtilityBill,
  useExpensesControllerRecover,
  useExpensesControllerVoid,
  useMasterLeasesControllerList,
  type Expense,
  type ExpensesControllerListView,
  type ManualExpenseDtoExpenseType,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import DateField from '../components/DateField';
import EntityPicker from '../components/EntityPicker';
import EntityMetrics from '../components/EntityMetrics';
import EntityCard from '../components/EntityCard';
import Section from '../components/Section';
import StatusTag from '../components/StatusTag';
import { formatDate, formatMoney, getErrorMessage } from '../lib/format';
import { today } from '../lib/format';
import { expenseStatusLabels, paymentMethodLabels } from '../lib/labels';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import ExpenseSummaryCard from './expenses/ExpenseSummaryCard';
import ExpenseDetail from './expenses/ExpenseDetail';
import layoutStyles from '../styles/layout.module.css';
import metricStyles from '../styles/metric.module.css';
import popupStyles from '../styles/popup.module.css';

type ExpenseAction = 'manual' | 'adjust' | 'pay' | 'recover' | 'utility' | null;
type ManualFields = {
  apartmentId: string[];
  masterLeaseId?: string[];
  expenseType?: ManualExpenseDtoExpenseType[];
  expenseCategory: string;
  amount: string;
  method: string[];
  paid?: string[];
  occurredDate: string;
  note?: string;
};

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
const methods = Object.entries(paymentMethodLabels)
  .filter(([value]) => value !== 'DEPOSIT_DEDUCT')
  .map(([value, label]) => ({ value, label }));
const manualExpenseTypes: ManualExpenseDtoExpenseType[] = [
  '装修改造',
  '卫生清洁',
  '商务活动',
  '其他',
];

/** 应付台账：查看、登记付款、登记经营支出及作废。 */
export default function ExpensesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const canView = hasPermission(user, 'expense:view');
  const canManage = hasPermission(user, 'expense:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const canViewMasterLeases = hasPermission(user, 'master_lease:view');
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
  const masterLeases = useMasterLeasesControllerList(
    { pageSize: 1000 },
    { query: { enabled: canViewMasterLeases } },
  );
  const apartmentOptions = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));
  const masterLeaseOptions = (masterLeases.data?.data.items ?? []).map(
    (item) => ({
      label: `${item.apartment?.name ?? '未知公寓'} · ${item.landlord?.name ?? '未知房东'}`,
      value: item.id,
    }),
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
  const manual = useExpensesControllerCreateManual({
    mutation: { onSuccess: refresh, onError },
  });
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
  const adjustExpense = useExpensesControllerAdjustManual({
    mutation: { onSuccess: refresh, onError },
  });
  const expenses = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
  const submitManual = (values: ManualFields) => {
    if (manual.isPending) return;
    manual.mutate({
      data: {
        apartmentId: values.apartmentId[0],
        ...(values.masterLeaseId?.[0]
          ? { masterLeaseId: values.masterLeaseId[0] }
          : {}),
        expenseType: values.expenseType?.[0] ?? '其他',
        expenseCategory: values.expenseCategory.trim(),
        amount: Number(values.amount),
        paid: values.paid?.[0] !== 'unpaid',
        method: (values.method?.[0] ?? 'OTHER') as NonNullable<
          import('@rental-hub/api-client').ManualExpenseDto['method']
        >,
        occurredDate: values.occurredDate,
        ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      },
    });
  };
  const submitAdjustment = (values: ManualFields & { reason: string }) => {
    if (!selected || adjustExpense.isPending) return;
    adjustExpense.mutate({
      id: selected.id,
      data: {
        apartmentId: values.apartmentId[0],
        ...(values.masterLeaseId?.[0]
          ? { masterLeaseId: values.masterLeaseId[0] }
          : {}),
        ...(selected.payee ? { payee: selected.payee } : {}),
        expenseCategory: values.expenseCategory.trim(),
        expenseType: values.expenseType?.[0] ?? '其他',
        amount: Number(values.amount),
        method: values.method[0] as NonNullable<
          import('@rental-hub/api-client').ManualExpenseDto['method']
        >,
        occurredDate: values.occurredDate,
        revision: selected.revision,
        reason: values.reason.trim(),
        ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      },
    });
  };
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
        <Popup
          visible={action === 'manual'}
          onClose={() => openAction(null)}
          onMaskClick={() => openAction(null)}
          bodyClassName={`${popupStyles.bottomSheetBody}`}
          showCloseButton
          destroyOnClose
        >
          <div className={popupStyles.formPopup}>
            <h2 className={popupStyles.popupTitle}>登记支出</h2>
            {action === 'manual' && (
              <Form
                initialValues={{
                  ...(apartmentId.length ? { apartmentId } : {}),
                  expenseType: ['其他'],
                  occurredDate: today(),
                  paid: ['unpaid'],
                }}
                onFinish={submitManual}
                footer={
                  <Button
                    block
                    color="primary"
                    type="submit"
                    loading={manual.isPending}
                    disabled={manual.isPending}
                  >
                    登记支出
                  </Button>
                }
              >
                <Form.Item
                  name="apartmentId"
                  label="归属公寓"
                  rules={[{ required: true }]}
                >
                  <EntityPicker
                    title="公寓"
                    placeholder="选择公寓"
                    options={apartmentOptions}
                    loading={apartments.isLoading}
                    error={apartments.error}
                    onRetry={() => void apartments.refetch()}
                  />
                </Form.Item>
                {canViewMasterLeases && (
                  <Form.Item name="masterLeaseId" label="关联拿房合同">
                    <EntityPicker
                      title="拿房合同"
                      placeholder="选择合同"
                      options={masterLeaseOptions}
                      loading={masterLeases.isLoading}
                      error={masterLeases.error}
                      onRetry={() => void masterLeases.refetch()}
                    />
                  </Form.Item>
                )}
                <Form.Item
                  name="expenseType"
                  label="支出类型"
                  rules={[{ required: true }]}
                  initialValue={['其他']}
                >
                  <Selector
                    options={manualExpenseTypes.map((value) => ({
                      value,
                      label: value,
                    }))}
                    columns={2}
                  />
                </Form.Item>
                <Form.Item
                  name="expenseCategory"
                  label="支出类目"
                  rules={[{ required: true }]}
                >
                  <Input placeholder="如：装修材料、家具、人工费、中介费" />
                </Form.Item>
                <Form.Item
                  name="amount"
                  label="金额"
                  rules={[{ required: true }]}
                >
                  <Input type="number" inputMode="decimal" min={0} />
                </Form.Item>
                <Form.Item
                  name="paid"
                  label="付款状态"
                  initialValue={['unpaid']}
                >
                  <Selector
                    options={[
                      { label: '待付款', value: 'unpaid' },
                      { label: '已付款', value: 'paid' },
                    ]}
                    columns={2}
                  />
                </Form.Item>
                <Form.Item name="method" label="付款方式（已付款时）">
                  <Selector options={methods} columns={3} />
                </Form.Item>
                <Form.Item
                  name="occurredDate"
                  label="发生日期"
                  initialValue={today()}
                  rules={[{ required: true }]}
                >
                  <DateField />
                </Form.Item>
                <Form.Item name="note" label="备注">
                  <Input />
                </Form.Item>
              </Form>
            )}
          </div>
        </Popup>
      </div>
    );
  }

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="finance" />
      <ExpenseSummaryCard apartmentId={apartmentId[0]} />
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageActions}>
          <span className={metricStyles.metricLabel}>{total} 条</span>
          {canManage && canViewApartments && (
            <Button size="small" onClick={() => openAction('manual')}>
              登记支出
            </Button>
          )}
        </div>
        <div className={layoutStyles.filterPanel}>
          <Tabs
            activeKey={view}
            onChange={(key) => {
              const next = new URLSearchParams(searchParams);
              next.set('view', key);
              setSearchParams(next, { replace: true });
            }}
          >
            {views.map((item) => (
              <Tabs.Tab title={item.title} key={item.key} />
            ))}
          </Tabs>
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
                  ? (expense.payee ?? '手工支出')
                  : `${expense.masterLease?.apartment?.name ?? expense.apartment?.name ?? '公寓'} · ${expense.masterLease?.landlord?.name ?? '拿房合同'}`;
              return (
                <EntityCard
                  key={expense.id}
                  title={origin}
                  subtitle={`${[expense.expenseType, expense.items.map((item) => item.name).join('、') || expense.expenseCategory || '应付费用'].filter(Boolean).join(' · ')} · ${formatDate(expense.periodStart)}`}
                  status={
                    <StatusTag
                      status={expense.status}
                      label={
                        expenseStatusLabels[expense.status] ?? expense.status
                      }
                    />
                  }
                  ariaLabel={`应付 ${origin} ${formatMoney(expense.totalAmount)}`}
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

      <Popup
        visible={action !== null}
        onClose={() => openAction(null)}
        onMaskClick={() => openAction(null)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        showCloseButton
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>
            {action === 'manual' || action === 'adjust'
              ? action === 'adjust'
                ? '调整手工支出'
                : '登记支出'
              : action === 'recover'
                ? '登记超额追回'
                : '登记付款'}
          </h2>
          {(action === 'manual' || action === 'adjust') && (
            <Form
              initialValues={
                action === 'adjust' && selected
                  ? {
                      apartmentId: [selected.apartmentId],
                      ...(selected.masterLeaseId
                        ? { masterLeaseId: [selected.masterLeaseId] }
                        : {}),
                      expenseType: [selected.expenseType ?? '其他'],
                      expenseCategory: selected.expenseCategory ?? '',
                      amount: String(selected.totalAmount),
                      method: ['OTHER'],
                      occurredDate: selected.occurredDate,
                      note: selected.note ?? '',
                    }
                  : action === 'manual'
                    ? {
                        ...(apartmentId.length ? { apartmentId } : {}),
                        expenseType: ['其他'],
                        occurredDate: today(),
                        paid: ['unpaid'],
                      }
                    : undefined
              }
              onFinish={action === 'adjust' ? submitAdjustment : submitManual}
              footer={
                <Button
                  block
                  color="primary"
                  type="submit"
                  loading={manual.isPending || adjustExpense.isPending}
                  disabled={manual.isPending || adjustExpense.isPending}
                >
                  {action === 'adjust' ? '保存调整' : '登记支出'}
                </Button>
              }
            >
              <Form.Item
                name="apartmentId"
                label="归属公寓"
                rules={[{ required: true }]}
              >
                <EntityPicker
                  title="公寓"
                  placeholder="选择公寓"
                  options={apartmentOptions}
                  loading={apartments.isLoading}
                  error={apartments.error}
                  onRetry={() => void apartments.refetch()}
                />
              </Form.Item>
              {canViewMasterLeases && (
                <Form.Item name="masterLeaseId" label="关联拿房合同">
                  <EntityPicker
                    title="拿房合同"
                    placeholder="选择合同"
                    options={masterLeaseOptions}
                    loading={masterLeases.isLoading}
                    error={masterLeases.error}
                    onRetry={() => void masterLeases.refetch()}
                  />
                </Form.Item>
              )}
              <Form.Item
                name="expenseType"
                label="支出类型"
                rules={[{ required: true }]}
                initialValue={['其他']}
              >
                <Selector
                  options={manualExpenseTypes.map((value) => ({
                    value,
                    label: value,
                  }))}
                  columns={2}
                />
              </Form.Item>
              <Form.Item
                name="expenseCategory"
                label="支出类目"
                rules={[{ required: true }]}
              >
                <Input placeholder="如：装修材料、家具、人工费、中介费" />
              </Form.Item>
              <Form.Item
                name="amount"
                label="金额"
                rules={[{ required: true }]}
              >
                <Input type="number" inputMode="decimal" />
              </Form.Item>
              {action === 'manual' && (
                <Form.Item
                  name="paid"
                  label="付款状态"
                  initialValue={['unpaid']}
                >
                  <Selector
                    options={[
                      { label: '待付款', value: 'unpaid' },
                      { label: '已付款', value: 'paid' },
                    ]}
                    columns={2}
                  />
                </Form.Item>
              )}
              <Form.Item name="method" label="付款方式（已付款时）">
                <Selector options={methods} columns={3} />
              </Form.Item>
              <Form.Item
                name="occurredDate"
                label="发生日期"
                initialValue={today()}
                rules={[{ required: true }]}
              >
                <DateField />
              </Form.Item>
              <Form.Item name="note" label="备注">
                <Input />
              </Form.Item>
              {action === 'adjust' && (
                <Form.Item
                  name="reason"
                  label="调整原因"
                  rules={[{ required: true }]}
                >
                  <Input />
                </Form.Item>
              )}
            </Form>
          )}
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
                  <Selector options={methods} columns={3} />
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
                  <Selector options={methods} columns={3} />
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
