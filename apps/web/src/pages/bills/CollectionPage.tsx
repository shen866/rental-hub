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
import { useRef, useState } from 'react';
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
import DetailPageLayout from '../../components/DetailPageLayout';
import useBillStatements from './useBillStatements';
import { statementStatus } from './statement-status';
import usePageBack from '../../hooks/usePageBack';
import AsyncContent from '../../components/AsyncContent';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { formatMoney, getErrorMessage } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import styles from './CollectionPage.module.css';
import cardStyles from '../../styles/card.module.css';
import fieldStyles from '../../styles/fields.module.css';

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
      const source = location.state as {
        returnToCheckout?: boolean;
        returnToSource?: boolean;
      } | null;
      if (source?.returnToCheckout || source?.returnToSource)
        goBack(destination);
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
      <p className={styles.instructions} aria-live="polite">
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
  /** 勾选顺序即核销顺序，仅同步系统建议的金额，保留手工填写的部分收款。 */
  function toggleStatement(id: string) {
    const ids = selected.includes(id)
      ? selected.filter((key) => key !== id)
      : [...selected, id];
    setSelection({ context, ids });
    const cents = collectibleCents(bills, ids);
    const current = form.getFieldValue('amount') as string | undefined;
    if (!current || Number(current) === suggestedAmount)
      form.setFieldValue('amount', (cents / 100).toFixed(2));
  }
  const confirmationDialog = (
    <Dialog
      visible={!!confirmation}
      title={
        <span
          className={
            confirmation?.difference === 'short'
              ? styles.shortfall
              : confirmation?.difference === 'over'
                ? styles.overpayment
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
          <Card className={cardStyles.card}>
            <h2 className={styles.leaseTitle}>{leaseLabel || '收款租约'}</h2>
            {canReadBills && (
              <fieldset className={styles.specifiedBills} disabled={busy}>
                <legend>租约账单</legend>
                {bills.length === 0 && <p>暂无账单</p>}
                {bills.map((bill) => {
                  const order = selected.indexOf(bill.id);
                  const Row = canChooseBills ? 'label' : 'div';
                  return (
                    <Row key={bill.id} className={styles.billRow}>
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
                  <div className={styles.error}>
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
              <p className={styles.receivableSummary} aria-live="polite">
                <span>
                  {singleBill && !unavailableIds.length
                    ? '账单待收金额'
                    : hasBills
                      ? '所选账单待收合计'
                      : '租约待收合计'}
                </span>
                <strong className={styles.receivable}>
                  {formatMoney(suggestedAmount ?? 0)}
                </strong>
              </p>
            )}
            {!singleBill && (
              <p className={styles.instructions}>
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
                amount: suggestedAmount
                  ? suggestedAmount.toFixed(2)
                  : undefined,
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
                  <Input
                    className={fieldStyles.fieldInput}
                    inputMode="numeric"
                  />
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
                <Input className={styles.receiptInput} inputMode="decimal" />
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
                <TextArea
                  className={fieldStyles.fieldTextarea}
                  rows={3}
                  showCount
                />
              </Form.Item>
            </Form>
          </Card>
        </AsyncContent>
      )}
      {confirmationDialog}
    </DetailPageLayout>
  );
}
