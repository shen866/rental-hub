import { App } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  invalidateBillQueries,
  useBillsControllerRecordPayment,
  type Bill,
  type RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import { StatusTag } from '../../components';
import PaymentModal from '../flows/PaymentModal';
import { useErrorMessage } from '../../lib/http';
import {
  billName,
  billRemaining,
  isOverdueBill,
  overdueDays,
  renderBillContent,
} from './bill';
import { formatAmount } from '../../lib/format';

/** 登记单张账单的收款，成功后刷新账单和流水。 */
export default function BillPaymentModal({
  paymentBill,
  onClose,
}: {
  paymentBill: Bill | null;
  onClose: () => void;
}) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const showError = useErrorMessage();
  const paymentMutation = useBillsControllerRecordPayment({
    mutation: {
      onSuccess: () => {
        message.success('收款成功');
        onClose();
        void invalidateBillQueries(queryClient, 'payment');
      },
      onError: showError,
    },
  });
  return (
    <PaymentModal
      open={paymentBill !== null}
      direction="collect"
      title="收款登记"
      okText="✓ 确认收款"
      initialAmount={paymentBill ? billRemaining(paymentBill) : undefined}
      initialMethod="WECHAT"
      confirmLoading={paymentMutation.isPending}
      hint={
        <span>
          支持部分收款：输入少于待收金额即记为部分收款，余款保留待收。
        </span>
      }
      summary={
        paymentBill && (
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 8,
              background: '#fafafa',
              padding: '14px 16px',
              marginBottom: 16,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                {paymentBill.lease && (
                  <b>
                    {paymentBill.lease?.room?.apartment?.name ?? ''}{' '}
                    {paymentBill.lease?.room?.roomNo ?? ''} ·{' '}
                    {paymentBill.lease?.tenant?.name ?? ''}
                  </b>
                )}
                <div className="ux-note" style={{ marginTop: 2 }}>
                  {billName(paymentBill)} · {renderBillContent(paymentBill)}
                </div>
              </div>
              {isOverdueBill(paymentBill) && (
                <StatusTag tone="red">
                  逾期 {overdueDays(paymentBill)} 天
                </StatusTag>
              )}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginTop: 12,
              }}
            >
              <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
                待收金额
              </span>
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  color: isOverdueBill(paymentBill)
                    ? 'var(--danger)'
                    : 'var(--text-1)',
                }}
              >
                {formatAmount(billRemaining(paymentBill))}
              </span>
            </div>
          </div>
        )
      }
      onCancel={onClose}
      onSubmit={(values) => {
        if (!paymentBill) return;
        paymentMutation.mutate({
          id: paymentBill.id,
          data: {
            requestId: values.requestId,
            amount: values.amount,
            discountAmount: values.discountAmount || 0,
            method: values.method as RecordPaymentDtoMethod,
            note: values.note,
            paidAt: values.paidAt?.format('YYYY-MM-DD'),
          },
        });
      }}
    />
  );
}
