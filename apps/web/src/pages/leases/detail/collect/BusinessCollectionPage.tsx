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
  bookingsControllerCreate,
  leaseChargesControllerIssue,
  leaseTransferControllerTransfer,
  leasesControllerSettleCheckoutPlan,
  useLeasesControllerGetById,
  type PaymentMethod,
  type SettleCheckoutDto,
  type TransferLeaseDto,
} from '@rental-hub/api-client';
import type { BookingCollectionDraft } from '../../../bookings/BookingFormPopup';
import DetailPageLayout from '../../../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import { formatMoney, getErrorMessage } from '../../../../lib/format';
import { paymentMethodLabels } from '../../../../lib/labels';

type CollectionDraft =
  | { kind: 'booking'; data: BookingCollectionDraft }
  | { kind: 'checkout'; leaseId: string; data: SettleCheckoutDto }
  | { kind: 'transfer'; leaseId: string; data: TransferLeaseDto };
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

/** 办理现场业务的收付，只提交本次业务对应的事务。 */
export default function BusinessCollectionPage({
  purpose,
}: {
  purpose: 'keys' | 'booking' | 'checkout' | 'transfer';
}) {
  const { id = '' } = useParams();
  const [form] = Form.useForm<CollectionForm>();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { user } = useAuth();
  const requestId = useRef(crypto.randomUUID());
  const [confirmation, setConfirmation] = useState<CollectionForm | null>(null);
  const draft = location.state as CollectionDraft | null;
  const booking =
    purpose === 'booking' && draft?.kind === 'booking' ? draft.data : undefined;
  const checkout =
    purpose === 'checkout' && draft?.kind === 'checkout' && draft.leaseId === id
      ? draft.data
      : undefined;
  const transfer =
    purpose === 'transfer' && draft?.kind === 'transfer' && draft.leaseId === id
      ? draft.data
      : undefined;
  const checkoutNet = checkout?.expectedNetAmount;
  const refundCheckout = checkoutNet !== undefined && checkoutNet < 0;
  const zeroCheckout = checkoutNet === 0;
  const keys = purpose === 'keys';
  const validContext =
    !params.has('billId') &&
    !params.has('statementId') &&
    (purpose === 'booking'
      ? !id && Boolean(booking?.requestId)
      : !!id && (keys || Boolean(transfer) || checkoutNet !== undefined));
  const canManageLease = hasPermission(user, 'lease:manage');
  const allowed = keys
    ? canManageLease && hasPermission(user, 'bill:manage')
    : purpose === 'checkout'
      ? canManageLease &&
        (zeroCheckout ||
          (refundCheckout
            ? hasPermission(user, 'payment:refund')
            : hasPermission(user, 'payment:collect')))
      : hasPermission(user, 'payment:collect') &&
        (purpose !== 'booking' ||
          (canManageLease && hasPermission(user, 'room:view')));
  const canReadLease = hasPermission(user, 'lease:view');
  const lease = useLeasesControllerGetById(id, {
    query: { enabled: !!id && validContext && allowed && canReadLease },
  });
  const suggestedAmount =
    booking?.depositAmount ??
    (checkoutNet !== undefined
      ? Math.abs(checkoutNet)
      : transfer?.expectedNetAmount);
  const defaultAmount = suggestedAmount?.toFixed(2) ?? '';
  const contract = lease.data?.data || undefined;
  const collection = useMutation({
    mutationFn: async (values: CollectionForm) => {
      const amount =
        booking?.depositAmount ??
        (zeroCheckout || refundCheckout ? 0 : Number(values.amount));
      const method = values.method?.[0];
      const note = values.note?.trim() || undefined;
      if (
        !validContext ||
        !allowed ||
        !Number.isFinite(amount) ||
        (keys || refundCheckout || zeroCheckout ? amount < 0 : amount <= 0) ||
        ((amount > 0 || refundCheckout) && !method)
      )
        throw new Error('请核对收款金额与支付方式');
      if (booking) {
        const { roomLabel: _roomLabel, ...data } = booking;
        await bookingsControllerCreate({ ...data, depositMethod: method });
        return '/bookings';
      }
      if (keys) {
        await leaseChargesControllerIssue(id, {
          quantity: Number(values.quantity),
          amount,
          method: amount ? method : undefined,
          note,
          requestId: requestId.current,
        });
      } else if (transfer || checkout) {
        const payment = {
          paymentAmount: amount,
          paymentMethod: method,
          paymentNote: note,
        };
        if (transfer) {
          const result = await leaseTransferControllerTransfer(id, {
            ...transfer,
            ...payment,
          });
          return `/leases/${result.data.renewal.leaseId}`;
        }
        const result = await leasesControllerSettleCheckoutPlan(id, {
          ...checkout,
          ...(refundCheckout
            ? { refundMethod: method }
            : zeroCheckout
              ? {}
              : payment),
        });
        return `/checkouts/${result.data.checkoutId}`;
      }
      return canReadLease ? `/leases/${id}` : '/bills';
    },
    onSuccess: async (destination) => {
      Toast.show(
        booking
          ? '定金已登记，预订已生成'
          : keys
            ? '钥匙发放已登记'
            : checkout
              ? '退房结算已完成'
              : '结算收款已登记',
      );
      void navigate(destination, { replace: true });
      await client.invalidateQueries();
    },
    onError: (error) =>
      Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
  });
  const leaseLabel = [
    contract?.room?.apartment?.name,
    contract?.room?.roomNo,
    contract?.tenant?.name,
  ]
    .filter(Boolean)
    .join(' · ');
  const title = keys
    ? '发放钥匙与押金收款'
    : purpose === 'booking'
      ? '预订定金收款'
      : purpose === 'transfer'
        ? '换房结算收款'
        : '退房结算';
  const heading = booking ? '预订定金账单' : leaseLabel || title;
  const methodLabel = refundCheckout ? '退付方式' : '收款方式';
  const actionLabel = refundCheckout
    ? '确认已退并完成结算'
    : zeroCheckout
      ? '确认两清并完成结算'
      : booking
        ? '确认实收并生成预订'
        : checkout
          ? '确认实收并完成结算'
          : keys
            ? '确认发放'
            : '确认收款';
  /** 核对本次收款与现场结算净额后提交。 */
  function submit(values: CollectionForm) {
    if (confirmation || collection.isPending) return;
    const amount = Number(values.amount);
    if (
      !booking &&
      !refundCheckout &&
      !zeroCheckout &&
      (!Number.isFinite(amount) || (keys ? amount < 0 : amount <= 0))
    ) {
      Toast.show('请核对收款金额');
      return;
    }
    if (
      (checkout || transfer) &&
      suggestedAmount !== undefined &&
      !refundCheckout &&
      !zeroCheckout
    ) {
      if (amount < suggestedAmount) {
        Toast.show(`本次结算须收足 ${formatMoney(suggestedAmount)}`);
        return;
      }
      setConfirmation(values);
      return;
    }
    collection.mutate(values);
  }
  return (
    <DetailPageLayout title={title} back={id ? `/leases/${id}` : '/bookings'}>
      {!allowed || !validContext ? (
        <p>
          {allowed ? '请从对应业务重新进入收款页。' : '当前账号没有办理权限。'}
        </p>
      ) : (
        <AsyncContent
          loading={lease.isLoading}
          error={id && canReadLease ? lease.error : undefined}
          onRetry={() => void lease.refetch()}
        >
          <Card className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card">
            <h2 className="leading-ui-body [overflow-wrap:anywhere]">
              {heading}
            </h2>
            {booking && (
              <p className="text-muted text-ui-secondary">
                {[booking.contactName, booking.roomLabel, booking.checkInDate]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {(booking || checkout || transfer) && (
              <p
                className="flex flex-wrap items-baseline justify-between gap-2 my-3 rounded-field bg-surface-info px-4 py-3"
                aria-live="polite"
              >
                <span>
                  {booking
                    ? '应收定金'
                    : refundCheckout
                      ? '应退净额'
                      : zeroCheckout
                        ? '本次两清'
                        : '应收净额'}
                </span>
                <strong className="text-ui-metric text-status-processing">
                  {formatMoney(suggestedAmount ?? 0)}
                </strong>
              </p>
            )}
            {keys && (
              <p className="my-3 text-muted text-ui-meta">
                按本次实际收取的押金登记，可填零。
              </p>
            )}
            <Form
              form={form}
              key={location.key}
              initialValues={{
                amount: defaultAmount,
                method: booking || checkout ? [] : ['BANK_TRANSFER'],
                quantity: '1',
              }}
              onFinish={(values: CollectionForm) => void submit(values)}
              footer={
                <Button
                  block
                  type="submit"
                  color="primary"
                  loading={collection.isPending}
                  disabled={collection.isPending || !!confirmation}
                >
                  {actionLabel}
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
              {!booking && !zeroCheckout && !refundCheckout && (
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
                  <Input className="field-input" inputMode="decimal" />
                </Form.Item>
              )}
              {!zeroCheckout && (
                <Form.Item
                  name="method"
                  label={methodLabel}
                  rules={[{ required: true, type: 'array', min: 1 }]}
                >
                  <Selector className="field-selector" options={methods} />
                </Form.Item>
              )}
              {!booking && !zeroCheckout && !refundCheckout && (
                <Form.Item name="note" label="备注">
                  <TextArea className="field-textarea" rows={3} showCount />
                </Form.Item>
              )}
            </Form>
          </Card>
        </AsyncContent>
      )}
      <Dialog
        visible={!!confirmation}
        title="核对现场结算收款"
        content={`本次实收 ${formatMoney(Number(confirmation?.amount ?? 0))}。超出结算净额的部分按账期核销其他账单，余款转为租约预付款。`}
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
    </DetailPageLayout>
  );
}
