import { TextArea, Button, Card, Dialog, Input, Toast } from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import {
  billsControllerRecoverStatement,
  leasePaymentsControllerRecordLeasePayment,
  useBillsControllerStatement,
  useLeasesControllerGetById,
  type BillStatementDto,
  type PaymentMethod,
} from '@rental-hub/api-client';
import Selector from '../../../../components/Selector';
import DescriptionList, {
  type DescriptionItem,
} from '../../../../components/DescriptionList/DescriptionList';
import Form from '../../../../components/Form';
import DetailPageLayout from '../../../../components/DetailPageLayout/DetailPageLayout';
import useBillStatements from '../../../bills/useBillStatements';
import { statementStatus } from '../../../bills/statement-status';
import usePageBack from '../../../../hooks/usePageBack';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import { formatMoney, getErrorMessage } from '../../../../lib/format';
import { paymentMethodLabels } from '../../../../lib/labels';

type CollectionForm = {
  amount: string;
  method: PaymentMethod[];
  note?: string;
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

/** 按待收账单登记租约收款，已核销的尾款按指定账单追缴。 */
export default function CollectionPage({
  statementId,
  onCollected,
}: {
  statementId?: string;
  onCollected?: () => void;
}) {
  const { id = '' } = useParams();
  const goBack = usePageBack();
  const [form] = Form.useForm<CollectionForm>();
  const amountInput = Form.useWatch('amount', form);
  const [params] = useSearchParams();
  const location = useLocation();
  const client = useQueryClient();
  const { user, apartment } = useAuth();
  const requestId = useRef(crypto.randomUUID());
  const [checking, setChecking] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    values: CollectionForm;
    statementIds?: string[];
    title: string;
    difference?: 'over' | 'short';
    amounts: DescriptionItem[];
    handling?: string;
  } | null>(null);
  const initialIds = statementId
    ? [statementId]
    : [...new Set(params.getAll('statementId'))];
  const [selection, setSelection] = useState<{
    context: string;
    ids: string[];
  }>();
  const context = [location.key, id, ...initialIds].join('/');
  const requestedIds =
    selection?.context === context ? selection.ids : initialIds;
  const purpose = params.get('purpose');
  const recoveryId =
    purpose === 'recovery' && requestedIds.length === 1
      ? requestedIds[0]
      : undefined;
  const validContext =
    !!id &&
    !params.has('billId') &&
    (!purpose || !!recoveryId) &&
    (!requestedIds.length || hasPermission(user, 'bill:view'));
  const allowed = hasPermission(user, 'payment:collect');
  const canReadBills = hasPermission(user, 'bill:view');
  const canReadLease = hasPermission(user, 'lease:view');
  const lease = useLeasesControllerGetById(id, {
    query: { enabled: !!id && validContext && allowed && canReadLease },
  });
  const statements = useBillStatements(
    { leaseId: id },
    !!id && !recoveryId && validContext && allowed && canReadBills,
  );
  const recoveryQuery = useBillsControllerStatement(recoveryId ?? '', {
    query: { enabled: !!recoveryId && validContext && allowed && canReadBills },
  });
  const bills = (canReadBills && statements.data) || [];
  const collectibleBills = bills.filter((bill) => bill.collectibleAmount > 0);
  const singleBill =
    !purpose && collectibleBills.length === 1 ? collectibleBills[0] : undefined;
  const canChooseBills = !purpose && collectibleBills.length > 1;
  const selected =
    !requestedIds.length && singleBill ? [singleBill.id] : requestedIds;
  const hasBills = selected.length > 0;
  const allocatableCents = collectibleCents(bills);
  const recoveryBill = recoveryQuery.data?.data;
  const recoverable =
    recoveryBill?.leaseId === id ? (recoveryBill?.recoverableAmount ?? 0) : 0;
  const unavailableIds = recoveryId
    ? recoverable > 0
      ? []
      : [recoveryId]
    : unavailableStatements(bills, selected);
  const suggestedAmount =
    (recoveryId ? recoverable : undefined) ??
    (purpose || !canReadBills
      ? undefined
      : (hasBills ? collectibleCents(bills, selected) : allocatableCents) /
        100);
  const defaultAmount = suggestedAmount?.toFixed(2) ?? '';
  const contract =
    lease.data?.data ||
    recoveryBill?.fees[0]?.lease ||
    bills[0]?.fees[0]?.lease;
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
        amount <= 0 ||
        !method
      )
        throw new Error('请核对收款金额与支付方式');
      if (recoveryId) {
        if (amount > recoverable)
          throw new Error('追缴金额超过账单剩余核销损失');
        await billsControllerRecoverStatement(recoveryId, {
          requestId: requestId.current,
          amount,
          method,
          note,
        });
        return `/bills/${recoveryId}`;
      }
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
      return initialIds.length === 1
        ? `/bills/${initialIds[0]}`
        : canReadLease
          ? `/leases/${id}`
          : '/bills';
    },
    onSuccess: async (destination) => {
      if (recoveryId) Toast.show('账单追缴已登记');
      if (onCollected) onCollected();
      else goBack(destination);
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
      <span className="review-summary mt-2" aria-live="polite">
        <span>
          预计核销 {formatMoney(Math.min(receiptCents, allocatableCents) / 100)}
        </span>
        <strong
          className={
            receiptCents > allocatableCents
              ? 'text-status-warning'
              : 'text-muted'
          }
        >
          未分配转预付款{' '}
          {formatMoney(Math.max(receiptCents - allocatableCents, 0) / 100)}
        </strong>
      </span>
    );
  const leaseLabel = [contract?.room?.roomNo, contract?.tenant?.name]
    .filter(Boolean)
    .join(' · ');
  const heading = recoveryId
    ? `账单追缴${recoveryBill ? ` · ${recoveryBill.ref}` : ''}`
    : leaseLabel || '收款租约';
  // 表单可能先用缓存余额初始化；账单刷新或勾选变化时，只更新尚未手填的金额。
  useEffect(() => {
    if (
      ((!purpose && statements.isSuccess) ||
        (recoveryId && recoveryQuery.isSuccess)) &&
      !form.isFieldTouched('amount')
    )
      form.setFieldValue('amount', defaultAmount);
  }, [
    defaultAmount,
    form,
    purpose,
    recoveryId,
    recoveryQuery.isSuccess,
    statements.isSuccess,
  ]);

  /** 核对最新待收额，待用户确认金额后登记账单收款。 */
  async function submit(values: CollectionForm) {
    if (
      unavailableIds.length ||
      checking ||
      confirmation ||
      collection.isPending
    )
      return;
    const amount = Number(values.amount);
    if (recoveryId) {
      collection.mutate({ values });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      Toast.show('请核对收款金额');
      return;
    }
    const received = {
      label: '本次实收',
      value: formatMoney(amount),
      valueClassName: 'font-semibold tabular-nums',
    };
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
          amounts: [received],
          handling:
            '系统将按账期从旧到新核销。少收部分保留待收，多收部分转为租约预付款。',
        });
        return;
      }
      const difference = Math.round(amount * 100) - dueCents;
      const statementIds = hasBills ? selected : undefined;
      const subject = singleBill ? '本账单' : hasBills ? '所选账单' : '本租约';
      const amounts = [
        {
          label: `${subject}待收`,
          value: formatMoney(dueCents / 100),
          valueClassName: 'tabular-nums',
        },
        received,
      ];
      if (difference === 0) {
        setConfirmation({
          values,
          statementIds,
          title: '确认全额收款？',
          amounts,
        });
        return;
      }
      const delta = formatMoney(Math.abs(difference) / 100);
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
        amounts,
        handling,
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
      content={
        confirmation && (
          <div className="text-start">
            {
              <div className="mb-3 break-all text-left">
                <strong>{apartment.name}</strong>
                <p className="supporting-text">{apartment.address}</p>
                <p className="mt-1">{leaseLabel}</p>
              </div>
            }
            <DescriptionList layout="rows" items={confirmation.amounts} />
            {confirmation.handling && (
              <p className="mt-2 supporting-text">{confirmation.handling}</p>
            )}
          </div>
        )
      }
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
  const content = (
    <>
      {!allowed || !validContext ? (
        <p>
          {allowed ? '请从对应业务重新进入收款页。' : '当前账号没有办理权限。'}
        </p>
      ) : (
        <AsyncContent
          loading={
            lease.isLoading || statements.isLoading || recoveryQuery.isLoading
          }
          error={lease.error ?? statements.error ?? recoveryQuery.error}
          onRetry={() => {
            if (recoveryId) void recoveryQuery.refetch();
            else if (canReadBills) void statements.refetch();
            if (canReadLease) void lease.refetch();
          }}
        >
          <Card className="card-frame">
            <h2 className="leading-ui-body [overflow-wrap:anywhere]">
              {heading}
            </h2>
            {recoveryId && (
              <p
                className="flex flex-wrap items-baseline justify-between gap-2 my-3 rounded-field bg-surface-info px-4 py-3"
                aria-live="polite"
              >
                <span>可追缴金额</span>
                <strong className="text-ui-metric text-income">
                  {formatMoney(suggestedAmount ?? 0)}
                </strong>
              </p>
            )}
            {canReadBills && !purpose && (
              <fieldset
                className="my-3 mx-0 min-w-0 rounded-field p-2 border border-solid border-line"
                disabled={busy}
              >
                <legend className="px-1 text-ui-secondary font-semibold">
                  租约账单
                </legend>
                {!collectibleBills.length && (
                  <p className="supporting-text p-1">暂无待收账单</p>
                )}
                {collectibleBills.map((bill) => {
                  const order = selected.indexOf(bill.id);
                  const Row = canChooseBills ? 'label' : 'div';
                  return (
                    <Row
                      key={bill.id}
                      className="grid min-h-11 grid-cols-1 items-center gap-y-1 gap-x-2 p-2 [overflow-wrap:anywhere] [label&]:cursor-pointer [label&:has(input:checked)]:bg-surface-info
                        [label&]:grid-cols-[auto_minmax(0,1fr)] [label&_small]:col-start-2
                        [&+&]:[border-top:1px_solid_var(--line)] [&_small]:text-muted
                        [&_small]:text-ui-secondary"
                    >
                      {canChooseBills && (
                        <input
                          type="checkbox"
                          checked={order >= 0}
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
                    {unavailableIds.map((id) => (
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
                      ? `所选 ${selected.length} 张账单待收合计`
                      : '租约待收合计'}
                </span>
                <strong className="text-income text-ui-metric leading-ui-display">
                  {formatMoney(suggestedAmount ?? 0)}
                </strong>
              </p>
            )}
            {!singleBill && !purpose && (
              <p className="mbs-2 mbe-3 meta-text">
                {hasBills
                  ? '先按勾选顺序核销，再按账期核销其他账单，余款记为租约预付款。'
                  : canChooseBills
                    ? '未勾选账单时，按账期从旧到新核销，余款记为租约预付款。'
                    : '按账期从旧到新核销，余款记为租约预付款。'}
              </p>
            )}
            <Form
              className="card-full-width"
              form={form}
              key={location.key}
              initialValues={{
                amount: defaultAmount,
                method: ['BANK_TRANSFER'],
              }}
              onFinish={(values: CollectionForm) => void submit(values)}
              footer={
                <Form.Submit
                  block

                  color="primary"
                  loading={checking || collection.isPending}
                  disabled={unavailableIds.length > 0 || busy}
                >
                  {recoveryId ? '确认追缴' : '确认收款'}
                </Form.Submit>
              }
            >
              <div className="form-field-pair [--form-column-min:21rem]">
                <Form.Item
                  name="amount"
                  label="收款金额（元）"
                  description={preview}
                  rules={[
                    {
                      required: true,
                      pattern: /^\d+(\.\d{1,2})?$/,
                      message: '请输入金额，最多两位小数',
                    },
                  ]}
                >
                  <Input className="field-input" inputMode="decimal" />
                </Form.Item>
                <Form.Item
                  name="method"
                  label="收款方式"
                  rules={[{ required: true, type: 'array', min: 1 }]}
                >
                  <Selector
                    columns={3}
                    className="field-selector [--selector-padding-inline:4px]"
                    options={methods}
                  />
                </Form.Item>
              </div>
              <Form.Item name="note" label="备注">
                <TextArea className="field-textarea" rows={3} showCount />
              </Form.Item>
            </Form>
          </Card>
        </AsyncContent>
      )}
      {confirmationDialog}
    </>
  );
  return onCollected ? (
    content
  ) : (
    <DetailPageLayout desktopDrawer title="登记收款" back={`/leases/${id}`}>
      {content}
    </DetailPageLayout>
  );
}
