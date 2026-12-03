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
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  billName,
  leaseChargesControllerIssue,
  leasePaymentsControllerRecordLeasePayment,
  leaseTransferControllerTransfer,
  leasesControllerSettleCheckoutPlan,
  getBillsControllerGetByIdQueryOptions,
  useBillsControllerLeaseGroups,
  useBillsControllerStatement,
  useLeasesControllerGetById,
  type PaymentMethod,
  type BillStatementDto,
  type SettleCheckoutDto,
  type TransferLeaseDto,
} from '@rental-hub/api-client';
import DetailPageLayout from '../../components/DetailPageLayout';
import ResponsivePopup from '../../components/ResponsivePopup';
import usePageBack from '../../hooks/usePageBack';
import viewStyles from './StatementView.module.css';
import AsyncContent from '../../components/AsyncContent';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { formatMoney, getErrorMessage } from '../../lib/format';
import { billStatusLabels, paymentMethodLabels } from '../../lib/labels';
import styles from './CollectionPage.module.css';
import cardStyles from '../../styles/card.module.css';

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

/** 从租约、账单或现场业务进入同一收款表单，结算和钥匙随其所属事务入账。 */
export default function CollectionPage({
  target,
  onClose,
}: { target?: BillStatementDto; onClose?: () => void } = {}) {
  const route = useParams();
  const id = target?.leaseId ?? route.id ?? '';
  const goBack = usePageBack();
  const [form] = Form.useForm<CollectionForm>();
  const amountInput = Form.useWatch('amount', form);
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { user } = useAuth();
  const requestId = useRef(crypto.randomUUID());
  const [sheetVisible, setSheetVisible] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    values: CollectionForm;
    title: string;
    difference?: 'over' | 'short';
    content: string;
  } | null>(null);
  const billIds = target ? [] : [...new Set(params.getAll('billId'))];
  const statementId = target?.id ?? params.get('statementId') ?? '';
  const hasBills = !!statementId || billIds.length > 0;
  const purpose = target ? null : params.get('purpose');
  const draft = location.state as SettlementDraft | null;
  const keys = purpose === 'keys';
  const validContext =
    (!purpose && !(statementId && billIds.length)) ||
    (!hasBills &&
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
    query: { enabled: allowed && !statementId && canReadLease },
  });
  const details = useQueries({
    queries: billIds.map((billId) =>
      getBillsControllerGetByIdQueryOptions(billId, {
        query: { enabled: allowed },
      }),
    ),
  });
  const receivables = useBillsControllerLeaseGroups(
    { leaseId: id, pageSize: 1 },
    {
      query: { enabled: allowed && canReadBills && !purpose },
    },
  );
  const bills = details.flatMap(({ data }) => (data?.data ? [data.data] : []));
  const parentId = statementId || bills[0]?.statementId || '';
  const statement = useBillsControllerStatement(parentId, {
    query: { enabled: allowed && !!parentId && canReadBills },
  });
  const suggestedAmount = statementId
    ? statement.data?.data.collectibleAmount
    : hasBills
      ? bills.reduce(
          (cents, bill) => cents + Math.round(bill.collectibleAmount * 100),
          0,
        ) / 100
      : purpose === 'transfer' && draft?.kind === 'transfer'
        ? draft.data.expectedNetAmount
        : purpose
          ? undefined
          : receivables.data?.data.items[0]?.collectibleRemaining;
  const contract = lease.data?.data || undefined;
  const collection = useMutation({
    mutationFn: async (values: CollectionForm) => {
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
          billIds: billIds.length ? billIds : undefined,
          statementId: statementId || undefined,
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
      return statementId
        ? `/bills/${statementId}`
        : bills.length === 1 && bills[0].statementId
          ? `/bills/${bills[0].statementId}?fee=${bills[0].id}`
          : canReadLease
            ? `/leases/${id}`
            : '/bills';
    },
    onSuccess: async (destination) => {
      if (purpose) Toast.show(keys ? '钥匙发放已登记' : '结算收款已登记');
      if (onClose) setSheetVisible(false);
      else if (
        hasBills &&
        (location.state as { returnToCheckout?: boolean } | null)
          ?.returnToCheckout
      )
        void navigate(-1);
      else void navigate(destination, { replace: true });
      await client.invalidateQueries();
    },
    onError: (error) =>
      Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
  });
  const group = receivables.data?.data.items[0];
  const receiptCents = Math.round(Number(amountInput) * 100);
  const allocatableCents = Math.round((group?.collectibleRemaining ?? 0) * 100);
  const preview = !purpose &&
    receivables.isSuccess &&
    receiptCents > 0 &&
    Number.isFinite(receiptCents) && (
      <p className={styles.instructions} aria-live="polite">
        预计核销 {formatMoney(Math.min(receiptCents, allocatableCents) / 100)} ·
        未分配转预付款{' '}
        {formatMoney(Math.max(receiptCents - allocatableCents, 0) / 100)}
      </p>
    );
  const leaseLabel = [
    contract?.room?.apartment?.name ?? group?.apartmentName,
    contract?.room?.roomNo ?? group?.roomNo,
    contract?.tenant?.name ?? group?.tenantName,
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
  useEffect(() => {
    if (statementId) setSheetVisible(true);
  }, [statementId]);

  /** 提交前核对最新待收额，差额及其去向经确认后才登记实收。 */
  async function submit(values: CollectionForm) {
    if (checking || confirmation || collection.isPending) return;
    const amount = Number(values.amount);
    if (!Number.isFinite(amount) || (keys ? amount < 0 : amount <= 0)) {
      Toast.show('请核对收款金额');
      return;
    }
    if (keys) {
      collection.mutate(values);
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
      if (statementId) {
        const latest = await statement.refetch({ throwOnError: true });
        const target = latest.data?.data;
        if (!target || target.leaseId !== id || target.collectibleAmount <= 0)
          throw new Error('本租约下该账单没有可收费用');
        dueCents = Math.round(target.collectibleAmount * 100);
      } else if (hasBills) {
        const latest = await Promise.all(
          details.map((query) => query.refetch({ throwOnError: true })),
        );
        dueCents = latest.reduce((sum, query) => {
          const bill = query.data?.data;
          if (!bill || bill.leaseId !== id)
            throw new Error('请重新核对本次结算账单');
          return sum + Math.round(bill.collectibleAmount * 100);
        }, 0);
      } else if (canReadBills) {
        const latest = await receivables.refetch({ throwOnError: true });
        dueCents = Math.round(
          (latest.data?.data.items[0]?.collectibleRemaining ?? 0) * 100,
        );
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
      if (difference === 0) {
        collection.mutate(values);
        return;
      }
      const delta = formatMoney(Math.abs(difference) / 100);
      const summary = `${hasBills ? '本次结算账单' : '本租约'}待收 ${formatMoney(dueCents / 100)}，本次实收 ${formatMoney(amount)}。`;
      const handling =
        difference < 0
          ? `实收将按${hasBills ? '本次结算账单顺序' : '账期从旧到新'}核销，剩余 ${delta} 保留待收，可下次继续收款。`
          : hasBills
            ? `本次结算账单优先核销，多出的 ${delta} 按账期核销本租约其他账单，余款转为租约预付款。`
            : `系统将按账期从旧到新核销，全部账单核销后的余款记为租约预付款。`;
      setConfirmation({
        values,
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
              collection.mutate(confirmation.values);
              setConfirmation(null);
            },
          },
        ],
      ]}
    />
  );
  if (statementId && validContext && allowed && canReadBills) {
    const currentStatement = statement.data?.data ?? target;
    const tenant = currentStatement?.fees[0]?.lease?.tenant?.name ?? '租客';
    const busy = checking || collection.isPending || !!confirmation;
    async function dismiss() {
      if (busy) return;
      if (
        form.isFieldsTouched() &&
        !(await Dialog.confirm({
          title: '放弃本次收款登记？',
          content: '已填写的金额和收款方式尚未提交。',
          cancelText: '继续填写',
          confirmText: '放弃登记',
        }))
      )
        return;
      setSheetVisible(false);
    }
    function afterClose() {
      if (onClose) onClose();
      else goBack(`/bills/${statementId}`);
    }
    const due = currentStatement?.collectibleAmount ?? 0;
    return (
      <ResponsivePopup
        formLayout
        visible={sheetVisible}
        afterClose={afterClose}
        label="登记收款"
        onClose={() => void dismiss()}
      >
        <AsyncContent
          loading={!currentStatement && statement.isLoading}
          error={statement.error}
          empty={!currentStatement}
          onRetry={() => void statement.refetch()}
        >
          {currentStatement && currentStatement.leaseId === id ? (
            <>
              <div className={viewStyles.person}>
                <span className={viewStyles.avatar}>{tenant.slice(0, 1)}</span>
                <div>
                  <strong>{tenant}</strong>
                  <small>
                    {currentStatement.ref} ·{' '}
                    {currentStatement.fees[0]?.lease?.room?.roomNo}
                  </small>
                </div>
              </div>
              <p className={styles.receivableSummary}>
                本次应收 <strong>{formatMoney(due)}</strong>
              </p>
              <Form
                form={form}
                initialValues={{ amount: due.toFixed(2), method: ['CASH'] }}
                onFinish={(values: CollectionForm) => void submit(values)}
                footer={
                  <div className={viewStyles.footerButtons}>
                    <Button
                      block
                      size="middle"
                      disabled={busy}
                      onClick={() => void dismiss()}
                    >
                      取消
                    </Button>
                    <Button
                      block
                      size="middle"
                      type="submit"
                      color="primary"
                      loading={checking || collection.isPending}
                      disabled={busy || due <= 0}
                    >
                      确认收款 {formatMoney(Number(amountInput) || 0)}
                    </Button>
                  </div>
                }
              >
                <Form.Item
                  name="amount"
                  label="收款金额"
                  rules={[
                    {
                      required: true,
                      pattern: /^\d+(\.\d{1,2})?$/,
                      message: '请输入金额，最多两位小数',
                    },
                  ]}
                >
                  <Input
                    className={viewStyles.amountInput}
                    inputMode="decimal"
                    aria-label="收款金额"
                  />
                </Form.Item>
                <div className={viewStyles.quick}>
                  <Button
                    size="small"
                    onClick={() => form.setFieldValue('amount', due.toFixed(2))}
                  >
                    全额收款
                  </Button>
                  <Button
                    size="small"
                    disabled={due < 0.02}
                    onClick={() =>
                      form.setFieldValue(
                        'amount',
                        (Math.round((due * 100) / 2) / 100).toFixed(2),
                      )
                    }
                  >
                    收一半
                  </Button>
                </div>
                {preview}
                <Form.Item
                  name="method"
                  label="收款方式"
                  rules={[{ required: true, type: 'array', min: 1 }]}
                >
                  <Selector options={methods} />
                </Form.Item>
                <Form.Item name="note" label="备注">
                  <TextArea rows={3} showCount placeholder="添加收款备注" />
                </Form.Item>
              </Form>
            </>
          ) : (
            <p>本次账单与租约不符。</p>
          )}
        </AsyncContent>
        {confirmationDialog}
      </ResponsivePopup>
    );
  }
  return (
    <DetailPageLayout title={title} back={`/leases/${id}`}>
      {!allowed || !validContext ? (
        <p>
          {allowed ? '请从对应业务重新进入收款页。' : '当前账号没有办理权限。'}
        </p>
      ) : (
        <AsyncContent
          loading={
            statement.isLoading ||
            lease.isLoading ||
            details.some((query) => query.isLoading) ||
            receivables.isLoading
          }
          error={
            statement.error ??
            lease.error ??
            receivables.error ??
            details.find((query) => query.isError)?.error
          }
          onRetry={() => {
            if (allowed && canReadBills && !purpose) void receivables.refetch();
            if (parentId && canReadBills) void statement.refetch();
            if (canReadLease) void lease.refetch();
            for (const query of details) void query.refetch();
          }}
        >
          {hasBills &&
          ((statementId && statement.data?.data.leaseId !== id) ||
            bills.length !== billIds.length ||
            bills.some((bill) => bill.leaseId !== id)) ? (
            <p role="alert" className={styles.error}>
              本次结算账单与本次租约不符。
            </p>
          ) : (
            <Card className={cardStyles.card}>
              <h2 className={styles.leaseTitle}>{leaseLabel || '收款租约'}</h2>
              {canReadBills && (
                <p className={styles.receivableSummary}>
                  <span>租约应收总金额</span>
                  <strong
                    className={
                      receivables.isSuccess
                        ? styles.receivable
                        : styles.unavailable
                    }
                  >
                    {receivables.isSuccess
                      ? formatMoney(group?.totalRemaining ?? 0)
                      : '暂不可用'}
                  </strong>
                </p>
              )}
              {hasBills && (
                <section
                  aria-label="本次结算账单"
                  className={styles.specifiedBills}
                >
                  <h3>本次结算账单 {statement.data?.data.ref}</h3>
                  <ul>
                    {statementId &&
                      statement.data?.data.fees.map((fee) => (
                        <li key={fee.id}>
                          <strong>{billName(fee)}</strong>
                          <span>{formatMoney(fee.issuedAmount)}</span>
                        </li>
                      ))}
                    {bills.map((bill) => (
                      <li key={bill.id}>
                        <div className={styles.billIdentity}>
                          <strong>{billName(bill)}</strong>
                          <small>{bill.ref}</small>
                        </div>
                        <div
                          className={styles.billBalance}
                          data-status={
                            bill.isOverdue
                              ? 'overdue'
                              : bill.collectibleAmount > 0
                                ? 'pending'
                                : 'inactive'
                          }
                        >
                          <small>
                            {bill.isOverdue
                              ? '逾期待收'
                              : (billStatusLabels[bill.status] ?? '待收')}
                          </small>
                          <strong>{formatMoney(bill.collectibleAmount)}</strong>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <p className={styles.instructions}>
                {keys
                  ? '按本次实际收取的押金登记，可填零。'
                  : purpose
                    ? '请收足结算净额。超出部分继续核销同租约其他账单，剩余记为租约预付款。'
                    : '优先核销本次结算账单，其余按租约账期从旧到新分配，剩余金额记为租约预付款。'}
              </p>
              <Form
                form={form}
                key={location.key}
                initialValues={{
                  amount: suggestedAmount ? String(suggestedAmount) : undefined,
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
                    disabled={
                      checking || !!confirmation || collection.isPending
                    }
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
                    <Input inputMode="numeric" />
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
                  <TextArea rows={3} showCount />
                </Form.Item>
              </Form>
            </Card>
          )}
        </AsyncContent>
      )}
      {confirmationDialog}
    </DetailPageLayout>
  );
}
