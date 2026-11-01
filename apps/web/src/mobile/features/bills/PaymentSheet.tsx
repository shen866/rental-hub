import { Form, Input, Selector, Toast } from 'antd-mobile';
import { useRef, useState } from 'react';
import {
  useBillsControllerRecordPayment,
  type Bill,
  type BillDetailResponseDto,
  type RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { outstanding, useRentalData } from '../../data/RentalDataContext';
import { errorMessage, money } from '../../lib/format';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

export default function PaymentSheet({
  bill,
  onClose,
  onSaved,
}: {
  bill: Bill | BillDetailResponseDto | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { refresh } = useRentalData();
  const [method, setMethod] = useState<RecordPaymentDtoMethod>('WECHAT');
  const [note, setNote] = useState('');
  const requestId = useRef(crypto.randomUUID());
  const intentBillId = useRef<string | null>(null);
  if (intentBillId.current !== (bill?.id ?? null)) {
    intentBillId.current = bill?.id ?? null;
    requestId.current = crypto.randomUUID();
  }
  const payment = useBillsControllerRecordPayment({
    mutation: {
      onSuccess() {
        Toast.show('收款成功，账单已销账');
        setNote('');
        void refresh();
        onSaved?.();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const can = usePermission();
  if (!can(PERMISSIONS.billManage)) return null;
  const amount = bill ? outstanding(bill) : 0;
  return (
    <FormSheet
      open={bill !== null}
      title={
        bill
          ? 'lease' in bill
            ? `${bill.lease.tenant.name} · ${bill.lease.room.roomNo}`
            : (bill.name ?? bill.ref)
          : ''
      }
      subtitle="登记收款"
      submitText={`确认收款 ${money(amount)}`}
      loading={payment.isPending}
      onClose={onClose}
      onSubmit={() => {
        if (!bill) return;
        const data = {
          requestId: requestId.current,
          amount,
          method,
          note: note || undefined,
        };
        payment.mutate({ id: bill.id, data });
      }}
    >
      <div className="payment-amount">
        <span>收款金额</span>
        <strong>{money(amount)}</strong>
        <small>账单全额 · 收款后自动销账</small>
      </div>
      <Form layout="vertical">
        <Form.Item label="收款方式">
          <Selector
            className="soft-selector"
            options={[
              { label: '微信支付', value: 'WECHAT' },
              { label: '支付宝', value: 'ALIPAY' },
              { label: '银行转账', value: 'BANK_TRANSFER' },
              { label: '现金', value: 'CASH' },
            ]}
            value={[method]}
            onChange={(value) => setMethod(value[0] ?? 'WECHAT')}
          />
        </Form.Item>
        <Form.Item label="流水备注">
          <Input
            placeholder="选填，如转账尾号"
            value={note}
            onChange={setNote}
          />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
