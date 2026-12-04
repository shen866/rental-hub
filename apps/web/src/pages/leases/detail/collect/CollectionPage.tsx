import {
  TextArea,
  Button,
  Card,
  Dialog,
  Form,
  Input,
  Selector,
  Toast,
} from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  leaseChargesControllerIssue,
  leasePaymentsControllerRecordLeasePayment,
  leaseTransferControllerTransfer,
  leasesControllerSettleCheckoutPlan,
  useLeasesControllerGetById,
  type BillStatementDto,
  type PaymentMethod,
  type SettleCheckoutDto,
  type TransferLeaseDto,
} from '@rental-hub/api-client';
import DetailPageLayout from '../../../../components/DetailPageLayout/DetailPageLayout';
import useBillStatements from '../../../bills/useBillStatements';
import { statementStatus } from '../../../bills/statement-status';
import usePageBack from '../../../../hooks/usePageBack';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import { formatMoney, getErrorMessage } from '../../../../lib/format';
import { paymentMethodLabels } from '../../../../lib/labels';

type SettlementDraft = { leaseId: string } & (
  | { kind: 'checkout'; data: SettleCheckoutDto }
  | { kind: 'transfer'; data: TransferLeaseDto }
);
type CollectionForm = {
  amount: string;
  method: PaymentMethod[];
  note?: string;
  quantity?: string;
};
const methods = Object.entries(paymentMethodLabels).map(([value, label]) => ({
  value,
  label,
}));

function collectibleCents(bills: BillStatementDto[], ids: string[] = []) {
  return bills.reduce(
    (sum, bill) =>
      sum +
      (!ids.length || ids.includes(bill.id)
        ? Math.round(bill.collectibleAmount * 100)
        : 0),
    0,
  );
}

function unavailableStatements(bills: BillStatementDto[], ids: string[]) {
  return ids.filter(
    (id) => !bills.some((bill) => bill.id === id && bill.collectibleAmount > 0),
  );
}

/** 从租约、账单或现场业务进入同一收款表单，结算和钥匙随其所属事务入账。 */
export default function CollectionPage() {
  const { id = '' } = useParams();
  const goBack = usePageBack();
  const [form] = Form.useForm<CollectionForm>();
  const amountInput = Form.useWatch('amount', form);
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { user } = useAuth();
  const requestId = useRef(crypto.randomUUID());
  const [checking, setChecking] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    values: CollectionForm;
    statementIds?: string[];
    title: string;
    difference?: 'over' | 'short';
    content: string;
  } | null>(null);
  const initialIds = [...new Set(params.getAll('statementId'))];
  const [selection, setSelection] = useState<{
    context: string;
    ids: string[];
  }>();
  const context = [location.key, id, ...initialIds].join('/');
  const requestedIds =
    selection?.context === context ? selection.ids : initialIds;
  const purpose = params.get('purpose');
  const draft = location.state as SettlementDraft | null;
  const keys = purpose === 'keys';
  const validContext =
    (!purpose &&
      !params.has('billId') &&
      (!requestedIds.length || hasPermission(user, 'bill:view'))) ||
    (!params.has('billId') &&
      !requestedIds.length &&
      (keys ||
        ((purpose === 'checkout' || purpose === 'transfer') &&
          draft?.kind === purpose &&
          draft.leaseId === id &&
          !!draft.data)));
  const allowed = keys
    ? hasPermission(user, 'lease:manage') && hasPermission(user, 'bill:manage')
    : hasPermission(user, 'payment:collect');
  const canReadBills = hasPermission(user, 'bill:view');
  const canReadLease = hasPermission(user, 'lease:view');
  const lease = useLeasesControllerGetById(id, {
    query: { enabled: allowed && canReadLease },
  });
  const statements = useBillStatements(
    { leaseId: id },
    allowed && canReadBills,
  );
  const bills = (canReadBills && statements.data) || [];
  const collectibleBills = bills.filter((bill) => bill.collectibleAmount > 0);
  const singleBill =
    !purpose && collectibleBills.length === 1 ? collectibleBills[0] : undefined;
  const canChooseBills = !purpose && collectibleBills.length > 1;
  const selected =
    !requestedIds.length && singleBill ? [singleBill.id] : requestedIds;
  const hasBills = selected.length > 0;
  const allocatableCents = collectibleCents(bills);
  const unavailableIds = unavailableStatements(bills, selected);
  const suggestedAmount =
    purpose === 'transfer' && draft?.kind === 'transfer'
      ? draft.data.expectedNetAmount
      : purpose || !canReadBills
        ? undefined
        : (hasBills ? collectibleCents(bills, selected) : allocatableCents) /
          100;
  const defaultAmount = suggestedAmount ? suggestedAmount.toFixed(2) : '';
  const contract = lease.data?.data || bills[0]?.fees[0]?.lease;
  const collection = useMutation({
    mutationFn: async ({
      values,
      statementIds,
    }: {
      values: CollectionForm;
      statementIds?: string[];
    }) => {
      const amount = Number(values.amount);
      const method = values.method?.[0];
      const note = values.note?.trim() || undefined;
      if (
        !validContext ||
        !allowed ||
        !Number.isFinite(amount) ||
        (keys ? amount < 0 : amount <= 0) ||
        (amount > 0 && !method)
      )
        throw new Error('请核对收款金额与支付方式');
      if (keys) {
        await leaseChargesControllerIssue(id, {
          quantity: Number(values.quantity),
          amount,
          method: amount ? method : undefined,
          note,
          requestId: requestId.current,
        });
      } else if (purpose && draft) {
        const payment = {
          paymentAmount: amount,
          paymentMethod: method,
          paymentNote: note,
        };
        if (draft.kind === 'transfer') {
          const result = await leaseTransferControllerTransfer(id, {
            ...draft.data,
            ...payment,
          });
          return `/leases/${result.data.renewal.leaseId}`;
        }
        const result = await leasesControllerSettleCheckoutPlan(id, {
          ...draft.data,
          ...payment,
        });
        return `/checkouts/${result.data.checkoutId}`;
      } else {
        const receipt = await leasePaymentsControllerRecordLeasePayment(id, {
          statementIds,
          amount,
          method,
          note,
          requestId: requestId.current,
        });
        if (receipt.data) {
          const remaining = receipt.data.reduce(
            (sum, row) => sum + Math.round(row.unallocatedAmount * 100),
            0,
          );
          Toast.show({
            icon: 'success',
            content: `实收 ${formatMoney(amount)}，已分摊 ${formatMoney((Math.round(amount * 100) - remaining) / 100)}，转为预付款 ${formatMoney(remaining / 100)}`,
          });
        }
      }
      return initialIds.length === 1
        ? `/bills/${initialIds[0]}`
        : canReadLease
          ? `/leases/${id}`
          : '/bills';
    },
    onSuccess: async (destination) => {
      if (purpose) Toast.show(keys ? '钥匙发放已登记' : '结算收款已登记');
      if (!purpose) goBack(destination);
      else void navigate(destination, { replace: true });
      await client.invalidateQueries();
    },
    onError: (error) =>
      Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
  });
  const receiptCents = Math.round(Number(amountInput) * 100);
  const busy = checking || collection.isPending || !!confirmation;
  const preview = canReadBills &&
    !purpose &&
    statements.isSuccess &&
    receiptCents > 0 &&
    Number.isFinite(receiptCents) && (
      <p
        className="mbs-2 mbe-3 text-muted text-ui-meta leading-ui-body"
        aria-live="polite"
      >
        预计核销 {formatMoney(Math.min(receiptCents, allocatableCents) / 100)} ·
        未分配转预付款{' '}
        {formatMoney(Math.max(receiptCents - allocatableCents, 0) / 100)}
      </p>
    );
  const leaseLabel = [
    contract?.room?.apartment?.name,
    contract?.room?.roomNo,
    contract?.tenant?.name,
  ]
    .filter(Boolean)
    .join(' · ');
  const title = keys
    ? '发放钥匙与押金收款'
    : purpose === 'transfer'
      ? '换房结算收款'
      : purpose === 'checkout'
        ? '退租结算收款'
        : '登记收款';
  // 表单可能先用缓存余额初始化；账单刷新或勾选变化时，只更新尚未手填的金额。
  useEffect(() => {
    if (!purpose && statements.isSuccess && !form.isFieldTouched('amount'))
      form.setFieldValue('amount', defaultAmount);
  }, [defaultAmount, form, purpose, statements.isSuccess]);

  /** 提交前核对最新待收额，差额及其去向经确认后才登记实收。 */
  async function submit(values: CollectionForm) {
    if (
      unavailableIds.length ||
      checking ||
      confirmation ||
      collection.isPending
    )
      return;
    const amount = Number(values.amount);
    if (!Number.isFinite(amount) || (keys ? amount < 0 : amount <= 0)) {
      Toast.show('请核对收款金额');
      return;
    }
    if (keys) {
      collection.mutate({ values });
      return;
    }
    const receipt = `本次实收 ${formatMoney(amount)}。`;
    if (purpose) {
      setConfirmation({
        values,
        title: '核对现场结算收款',
        content:
          receipt +
          '系统将核对结算净额。少收时无法完成结算，本次不会入账；超出部分按账期核销其他账单，余款转为租约预付款。',
      });
      return;
    }
    setChecking(true);
    try {
      let dueCents: number;
      if (canReadBills) {
        const latest = await statements.refetch({ throwOnError: true });
        const available = latest.data ?? [];
        if (unavailableStatements(available, selected).length) {
          throw new Error('所选账单已不可收，请核对后重新选择');
        }
        dueCents = collectibleCents(available, selected);
      } else {
        setConfirmation({
          values,
          title: '核对租约收款',
          content:
            receipt +
            '系统将按账期从旧到新核销。少收部分保留待收，多收部分转为租约预付款。',
        });
        return;
      }
      const difference = Math.round(amount * 100) - dueCents;
      const statementIds = hasBills ? selected : undefined;
      if (difference === 0) {
        collection.mutate({ values, statementIds });
        return;
      }
      const delta = formatMoney(Math.abs(difference) / 100);
      const subject = singleBill ? '本账单' : hasBills ? '所选账单' : '本租约';
      const summary = `${subject}待收 ${formatMoney(dueCents / 100)}，本次实收 ${formatMoney(amount)}。`;
      const handling =
        difference < 0
          ? singleBill
            ? `实收计入本账单，剩余 ${delta} 保留待收。`
            : `实收将按${hasBills ? '勾选顺序' : '账期从旧到新'}核销，剩余 ${delta} 保留待收。`
          : hasBills
            ? `${subject}优先核销，多出的 ${delta} 按账期核销本租约其他账单，余款转为租约预付款。`
            : `系统将按账期从旧到新核销，全部账单核销后的余款记为租约预付款。`;
      setConfirmation({
        values,
        statementIds,
        difference: difference > 0 ? 'over' : 'short',
        title: `确认${difference > 0 ? '多收' : '少收'} ${delta}？`,
        content: summary + handling,
      });
    } catch (error) {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    } finally {
      setChecking(false);
    }
  }
  /** 按勾选顺序记录账单的核销优先级。 */
  function toggleStatement(id: string) {
    const ids = selected.includes(id)
      ? selected.filter((key) => key !== id)
      : [...selected, id];
    setSelection({ context, ids });
  }
  const confirmationDialog = (
    <Dialog
      visible={!!confirmation}
      title={
        <span
          className={
            confirmation?.difference === 'short'
              ? 'text-status-warning'
              : confirmation?.difference === 'over'
                ? 'text-status-processing'
                : undefined
          }
        >
          {confirmation?.title}
        </span>
      }
      content={confirmation?.content}
      actions={[
        [
          {
            key: 'cancel',
            text: '返回修改',
            onClick: () => setConfirmation(null),
          },
          {
            key: 'confirm',
            text: '确认登记',
            bold: true,
            onClick: () => {
              if (!confirmation || collection.isPending) return;
              collection.mutate(confirmation);
              setConfirmation(null);
            },
          },
        ],
      ]}
    />
  );
  return (
    <DetailPageLayout title={title} back={`/leases/${id}`}>
      {!allowed || !validContext ? (
        <p>
          {allowed ? '请从对应业务重新进入收款页。' : '当前账号没有办理权限。'}
        </p>
      ) : (
        <AsyncContent
          loading={lease.isLoading || statements.isLoading}
          error={lease.error ?? statements.error}
          onRetry={() => {
            if (canReadBills) void statements.refetch();
            if (canReadLease) void lease.refetch();
          }}
        >
          <Card className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card">
            <h2 className="leading-ui-body [overflow-wrap:anywhere]">
              {leaseLabel || '收款租约'}
            </h2>
            {canReadBills && (
              <fieldset
                className="my-3 mx-0 p-2 border border-solid border-line"
                disabled={busy}
              >
                <legend>租约账单</legend>
                {bills.length === 0 && <p>暂无账单</p>}
                {bills.map((bill) => {
                  const order = selected.indexOf(bill.id);
                  const Row = canChooseBills ? 'label' : 'div';
                  return (
                    <Row
                      key={bill.id}
                      className="grid grid-cols-1 items-center gap-y-1 gap-x-2 p-2 [overflow-wrap:anywhere]
                        [label&]:grid-cols-[auto_minmax(0,1fr)] [label&_small]:col-start-2
                        [&+&]:[border-top:1px_solid_var(--line)] [&_small]:text-muted
                        [&_small]:text-ui-secondary"
                    >
                      {canChooseBills && (
                        <input
                          type="checkbox"
                          checked={order >= 0}
                          disabled={bill.collectibleAmount <= 0 && order < 0}
                          onChange={() => toggleStatement(bill.id)}
                        />
                      )}
                      <span>
                        {bill.billingMonth} · {bill.ref}
                        {order >= 0 &&
                          selected.length > 1 &&
                          ` · 第 ${order + 1} 笔`}
                      </span>
                      <small>
                        {statementStatus(bill)} · 账单{' '}
                        {formatMoney(bill.totalAmount)} · 待收{' '}
                        {formatMoney(bill.collectibleAmount)}
                      </small>
                    </Row>
                  );
                })}
                {unavailableIds.length > 0 && (
                  <div className="text-status-error">
                    所选账单已不可收，请移除后重新核对。
                    {unavailableIds
                      .filter(
                        (id) =>
                          !canChooseBills ||
                          !bills.some((bill) => bill.id === id),
                      )
                      .map((id) => (
                        <Button
                          key={id}
                          size="small"
                          onClick={() => toggleStatement(id)}
                        >
                          移除 {bills.find((bill) => bill.id === id)?.ref ?? id}
                        </Button>
                      ))}
                  </div>
                )}
              </fieldset>
            )}
            {canReadBills && !purpose && (
              <p
                className="flex items-baseline justify-between flex-wrap gap-y-1 gap-x-3 mbs-2 mbe-4 py-3 px-4
                  rounded-[10px] bg-surface-info text-ui-secondary"
                aria-live="polite"
              >
                <span>
                  {singleBill && !unavailableIds.length
                    ? '账单待收金额'
                    : hasBills
                      ? '所选账单待收合计'
                      : '租约待收合计'}
                </span>
                <strong className="text-status-processing text-ui-metric leading-ui-display">
                  {formatMoney(suggestedAmount ?? 0)}
                </strong>
              </p>
            )}
            {!singleBill && (
              <p className="mbs-2 mbe-3 text-muted text-ui-meta leading-ui-body">
                {keys
                  ? '按本次实际收取的押金登记，可填零。'
                  : purpose
                    ? '请收足结算净额。超出部分继续核销同租约其他账单，剩余记为租约预付款。'
                    : hasBills
                      ? '先按勾选顺序核销，再按账期核销其他账单，余款记为租约预付款。'
                      : canChooseBills
                        ? '未勾选账单时，按账期从旧到新核销，余款记为租约预付款。'
                        : '按账期从旧到新核销，余款记为租约预付款。'}
              </p>
            )}
            <Form
              form={form}
              key={location.key}
              initialValues={{
                amount: defaultAmount,
                method: ['BANK_TRANSFER'],
                quantity: '1',
              }}
              onFinish={(values: CollectionForm) => void submit(values)}
              footer={
                <Button
                  block
                  type="submit"
                  color="primary"
                  loading={checking || collection.isPending}
                  disabled={unavailableIds.length > 0 || busy}
                >
                  {keys ? '确认发放' : '确认收款'}
                </Button>
              }
            >
              {keys && (
                <Form.Item
                  name="quantity"
                  label="发放数量（把）"
                  rules={[{ required: true, pattern: /^[1-9]\d*$/ }]}
                >
                  <Input className="field-input" inputMode="numeric" />
                </Form.Item>
              )}
              <Form.Item
                name="amount"
                label="收款金额（元）"
                rules={[
                  {
                    required: true,
                    pattern: /^\d+(\.\d{1,2})?$/,
                    message: '请输入金额，最多两位小数',
                  },
                ]}
              >
                <Input
                  className="[--color:var(--status-success)] [--text-body:var(--text-title)] font-semibold field-input"
                  inputMode="decimal"
                />
              </Form.Item>
              {preview}
              <Form.Item
                name="method"
                label="支付方式"
                rules={[{ required: true, type: 'array', min: 1 }]}
              >
                <Selector options={methods} />
              </Form.Item>
              <Form.Item name="note" label="备注">
                <TextArea className="field-textarea" rows={3} showCount />
              </Form.Item>
            </Form>
          </Card>
        </AsyncContent>
      )}
      {confirmationDialog}
    </DetailPageLayout>
  );
}
