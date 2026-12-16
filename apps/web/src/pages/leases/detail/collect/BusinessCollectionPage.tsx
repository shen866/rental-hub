import {
  Button,
  TextArea,
  Card,
  Dialog,
  Input,
  Result,
  Toast,
} from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../../../lib/businessRoutes';
import {
  bookingsControllerCreate,
  leaseChargesControllerIssue,
  leaseChargesControllerIncidental,
  leaseTransferControllerTransfer,
  useLeasesControllerGetById,
  type PaymentMethod,
  type TransferLeaseDto,
} from '@rental-hub/api-client';
import Selector from '../../../../components/Selector';
import Form from '../../../../components/Form';
import type { BookingCollectionDraft } from '../../../bookings/BookingFormPopup';
import DetailPageLayout from '../../../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import usePageBack from '../../../../hooks/usePageBack';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import { formatMoney, getErrorMessage, today } from '../../../../lib/format';
import { paymentMethodLabels } from '../../../../lib/labels';

import DateField from '../../../../components/DateField';

type CollectionDraft =
  | { kind: 'booking'; data: BookingCollectionDraft }
  | { kind: 'transfer'; leaseId: string; data: TransferLeaseDto };
type CollectionForm = {
  amount: string;
  method: PaymentMethod[];
  note?: string;
  quantity?: string;
  name?: string;
  date?: string;
};
const methods = Object.entries(paymentMethodLabels).map(([value, label]) => ({
  value,
  label,
}));

/** 办理现场业务的收付，只提交本次业务对应的事务。 */
export default function BusinessCollectionPage({
  purpose,
}: {
  purpose: 'incidental' | 'keys' | 'booking' | 'transfer';
}) {
  const { id = '' } = useParams();
  const [form] = Form.useForm<CollectionForm>();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useBusinessNavigate();
  const goBack = usePageBack();
  const client = useQueryClient();
  const { user, apartment } = useAuth();
  const requestId = useRef(crypto.randomUUID());
  const [confirmation, setConfirmation] = useState<CollectionForm | null>(null);
  const draft = location.state as CollectionDraft | null;
  const booking =
    purpose === 'booking' && draft?.kind === 'booking' ? draft.data : undefined;
  const transfer =
    purpose === 'transfer' && draft?.kind === 'transfer' && draft.leaseId === id
      ? draft.data
      : undefined;
  const incidental = purpose === 'incidental';
  const keys = purpose === 'keys';
  const validContext =
    !params.has('billId') &&
    !params.has('statementId') &&
    (purpose === 'booking'
      ? !id && Boolean(booking?.requestId)
      : !!id && (incidental || keys || Boolean(transfer)));
  const canManageLease = hasPermission(user, 'lease:manage');
  const allowed = keys
    ? canManageLease && hasPermission(user, 'bill:manage')
    : hasPermission(user, 'payment:collect') &&
      (!incidental || hasPermission(user, 'bill:manage')) &&
      (purpose !== 'booking' ||
        (canManageLease && hasPermission(user, 'room:view')));
  const canReadLease = hasPermission(user, 'lease:view');
  const lease = useLeasesControllerGetById(id, {
    query: { enabled: !!id && validContext && allowed && canReadLease },
  });
  const suggestedAmount = booking?.depositAmount ?? transfer?.expectedNetAmount;
  const defaultAmount = suggestedAmount?.toFixed(2) ?? '';
  const contract = lease.data?.data || undefined;
  const collection = useMutation({
    mutationFn: async (values: CollectionForm) => {
      const amount = booking?.depositAmount ?? Number(values.amount);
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
      if (booking) {
        const { roomLabel: _roomLabel, ...data } = booking;
        await bookingsControllerCreate({ ...data, depositMethod: method });
        return '/bookings';
      }
      if (incidental) {
        if (!values.name?.trim() || !values.date)
          throw new Error('请填写费用名称和发生日期');
        await leaseChargesControllerIncidental(id, {
          requestId: requestId.current,
          amount,
          method,
          note,
          name: values.name.trim(),
          date: values.date,
        });
      } else if (keys) {
        await leaseChargesControllerIssue(id, {
          quantity: Number(values.quantity),
          amount,
          method: amount ? method : undefined,
          note,
          requestId: requestId.current,
        });
      } else if (transfer) {
        const payment = {
          paymentAmount: amount,
          paymentMethod: method,
          paymentNote: note,
        };
        const result = await leaseTransferControllerTransfer(id, {
          ...transfer,
          ...payment,
        });
        return `/leases/${result.data.renewal.leaseId}`;
      }
      return canReadLease ? `/leases/${id}` : '/bills';
    },
    onSuccess: async (destination) => {
      Toast.show(
        booking
          ? '定金已登记，预订已生成'
          : keys
            ? '钥匙发放已登记'
            : incidental
              ? '临时收费已收款'
              : '已收款，换房完成',
      );
      if (keys || incidental) goBack(destination);
      else if (booking) {
        // 成功后回到预订列表，避免再次展示上一条历史记录中的未提交草稿。
        void navigate(destination, {
          replace: true,
          state: { returnToParent: true },
        });
      } else void navigate(destination, { replace: true });
      await client.invalidateQueries();
    },
    onError: (error) =>
      Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
  });
  const leaseLabel = [contract?.room?.roomNo, contract?.tenant?.name]
    .filter(Boolean)
    .join(' · ');
  const title = incidental
    ? '临时收费'
    : keys
      ? '发放钥匙与押金收款'
      : purpose === 'booking'
        ? '预订定金收款'
        : '换房结算收款';
  const heading = booking ? '预订定金账单' : leaseLabel || title;
  const actionLabel = booking
    ? '确认实收并生成预订'
    : keys
      ? '确认发放'
      : '确认收款';
  /** 核对本次收款与现场结算净额后提交。 */
  function submit(values: CollectionForm) {
    if (confirmation || collection.isPending) return;
    const amount = Number(values.amount);
    if (
      !booking &&
      (!Number.isFinite(amount) || (keys ? amount < 0 : amount <= 0))
    ) {
      Toast.show('请核对收款金额');
      return;
    }
    if (transfer && suggestedAmount !== undefined) {
      if (transfer.collectFirst && amount !== suggestedAmount) {
        Toast.show('合并结算请按确认金额收款');
        return;
      }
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
    <DetailPageLayout
      footer={
        allowed &&
        !validContext && (
          <Button
            block
            color="primary"
            size="middle"
            onClick={() =>
              void navigate(id ? `/leases/${id}` : '/bookings', {
                replace: true,
              })
            }
          >
            {id ? '返回租约详情' : '返回预订'}
          </Button>
        )
      }
      desktopDrawer
      title={title}
      back={id ? `/leases/${id}` : '/bookings'}
    >
      {!allowed || !validContext ? (
        <Result
          className="card-frame"
          status="info"
          title={allowed ? '缺少收款资料' : '当前账号没有办理权限。'}
          description={allowed ? '请从对应业务重新进入收款页。' : undefined}
        />
      ) : (
        <AsyncContent
          loading={lease.isLoading}
          error={id && canReadLease ? lease.error : undefined}
          onRetry={() => void lease.refetch()}
        >
          <Card className="card-frame">
            <h2 className="leading-ui-body [overflow-wrap:anywhere]">
              {heading}
            </h2>
            {booking && (
              <div className="grid gap-1 mt-3 text-ui-secondary text-muted">
                <span>
                  预订人 ·
                  <strong className="text-ink">
                    {booking.contactName || '未登记姓名'}
                  </strong>
                </span>
                {booking.roomLabel && <span>房间 · {booking.roomLabel}</span>}
                {booking.checkInDate && (
                  <span>计划入住 · {booking.checkInDate}</span>
                )}
              </div>
            )}
            {(booking || transfer) && (
              <p
                className="flex flex-wrap items-baseline justify-between gap-2 my-3 rounded-field bg-surface-info px-4 py-3"
                aria-live="polite"
              >
                <span>{booking ? '应收定金' : '应收净额'}</span>
                <strong className="text-ui-metric text-income">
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
              className="card-full-width"
              form={form}
              key={location.key}
              initialValues={{
                amount: defaultAmount,
                method: booking ? [] : ['BANK_TRANSFER'],
                quantity: '1',
                date: today(),
              }}
              onFinish={(values: CollectionForm) => void submit(values)}
              footer={
                <Form.Submit
                  block

                  color="primary"
                  loading={collection.isPending}
                  disabled={collection.isPending || !!confirmation}
                >
                  {actionLabel}
                </Form.Submit>
              }
            >
              {incidental && (
                <div className="form-field-pair">
                  <Form.Item
                    name="name"
                    label="费用名称"
                    rules={[{ required: true, whitespace: true }]}
                  >
                    <Input className="field-input" maxLength={50} />
                  </Form.Item>
                  <Form.Item
                    name="date"
                    label="发生日期"
                    rules={[{ required: true }]}
                  >
                    <DateField
                      minDate={contract?.startDate.slice(0, 10)}
                      maxDate={today()}
                    />
                  </Form.Item>
                </div>
              )}
              {keys && (
                <Form.Item
                  name="quantity"
                  label="发放数量（把）"
                  rules={[{ required: true, pattern: /^[1-9]\d*$/ }]}
                >
                  <Input className="field-input" inputMode="numeric" />
                </Form.Item>
              )}
              {!booking && (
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
              {!booking && (
                <Form.Item name="note" label="备注">
                  <TextArea
                    className="field-textarea"
                    rows={3}
                    maxLength={incidental ? 500 : undefined}
                    showCount
                  />
                </Form.Item>
              )}
            </Form>
          </Card>
        </AsyncContent>
      )}
      <Dialog
        visible={!!confirmation}
        title="核对现场结算收款"
        content={
          <>
            {
              <div className="mb-3 break-all text-left">
                <strong>{apartment.name}</strong>
                <p className="supporting-text">{apartment.address}</p>
                <p className="mt-1">{leaseLabel}</p>
              </div>
            }
            {`本次实收 ${formatMoney(Number(confirmation?.amount ?? 0))}。超出结算净额的部分按账期核销其他账单，余款转为租约预付款。`}
          </>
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
    </DetailPageLayout>
  );
}
