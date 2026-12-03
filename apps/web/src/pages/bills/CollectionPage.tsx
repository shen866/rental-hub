import {
  Button,
  Card,
  Dialog,
  Form,
  Input,
  Selector,
  Toast,
} from 'antd-mobile';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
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
  useLeasesControllerGetById,
  type PaymentMethod,
  type SettleCheckoutDto,
  type TransferLeaseDto,
} from '@rental-hub/api-client';
import DetailPageLayout from '../../components/DetailPageLayout';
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
export default function CollectionPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { user } = useAuth();
  const requestId = useRef(crypto.randomUUID());
  const [checking, setChecking] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    values: CollectionForm;
    title: string;
    difference?: 'over' | 'short';
    content: string;
  } | null>(null);
  const billIds = [...new Set(params.getAll('billId'))];
  const hasBills = billIds.length > 0;
  const purpose = params.get('purpose');
  const draft = location.state as SettlementDraft | null;
  const keys = purpose === 'keys';
  const validContext =
    !purpose ||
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
    query: { enabled: allowed && canReadLease },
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
      query: { enabled: allowed && canReadBills },
    },
  );
  const bills = details.flatMap(({ data }) => (data?.data ? [data.data] : []));
  const suggestedAmount = hasBills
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
        await leasePaymentsControllerRecordLeasePayment(id, {
          billIds: hasBills ? billIds : undefined,
          amount,
          method,
          note,
          requestId: requestId.current,
        });
      }
      return billIds.length === 1
        ? `/bills/${billIds[0]}`
        : canReadLease
          ? `/leases/${id}`
          : '/bills';
    },
    onSuccess: async (destination) => {
      Toast.show(keys ? '钥匙发放已登记' : '收款已登记');
      if (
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
      if (hasBills) {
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
  return (
    <DetailPageLayout title={title} back={`/leases/${id}`}>
      {!allowed || !validContext ? (
        <p>
          {allowed ? '请从对应业务重新进入收款页。' : '当前账号没有办理权限。'}
        </p>
      ) : (
        <AsyncContent
          loading={
            lease.isLoading ||
            details.some((query) => query.isLoading) ||
            receivables.isLoading
          }
          error={lease.error ?? details.find((query) => query.isError)?.error}
          onRetry={() => {
            if (canReadLease) void lease.refetch();
            for (const query of details) void query.refetch();
          }}
        >
          {hasBills &&
          (bills.length !== billIds.length ||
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
                  <h3>本次结算账单</h3>
                  <ul>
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
                <Form.Item
                  name="method"
                  label="支付方式"
                  rules={[{ required: true, type: 'array', min: 1 }]}
                >
                  <Selector options={methods} columns={3} />
                </Form.Item>
                <Form.Item name="note" label="备注">
                  <Input />
                </Form.Item>
              </Form>
            </Card>
          )}
        </AsyncContent>
      )}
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
    </DetailPageLayout>
  );
}
