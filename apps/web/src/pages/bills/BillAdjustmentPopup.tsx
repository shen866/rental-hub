import { BillOutline } from 'antd-mobile-icons';
import { useRef } from 'react';
import { Input, Selector, Button, Form, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  invalidateBillQueries,
  useBillsControllerCreateDifference,
  billDifferenceOptions,
  type CreateBillDifferenceDtoType,
  type BillDetailResponseDto,
} from '@rental-hub/api-client';
import { amountRule } from '../../lib/amount-rule';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import { getErrorMessage } from '../../lib/format';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

/** 为已出账费用开具独立的差额账单。 */
export default function BillAdjustmentPopup({
  bill,
  visible,
  onClose,
}: {
  bill: BillDetailResponseDto;
  visible: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const handlers = {
    mutation: {
      onSuccess: async () => {
        Toast.show({
          icon: 'success',
          content: '差额账单已生成',
        });
        requestId.current = crypto.randomUUID();
        onClose();
        await invalidateBillQueries(queryClient);
      },
      onError: (error: unknown) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  };
  const difference = useBillsControllerCreateDifference(handlers);
  const pending = difference.isPending;
  /** 提交差额和原因，重试沿用同一请求编号。 */
  const submit = (values: {
    amount: string;
    reason: string;
    type?: CreateBillDifferenceDtoType[];
  }) => {
    difference.mutate({
      id: bill.id,
      data: {
        revision: bill.revision,
        requestId: requestId.current,
        type: values.type?.[0] ?? 'SUPPLEMENT',
        amount: Number(values.amount),
        reason: values.reason.trim(),
      },
    });
  };

  return (
    <Popup
      visible={visible}
      onClose={pending ? undefined : onClose}
      onMaskClick={pending ? undefined : onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout
        title="开具差额调整单"
        onClose={pending ? undefined : onClose}
      >
        <p className={popupStyles.popupSubtitle}>
          原费用 {bill.ref}。减免优先抵扣该项欠费，剩余应退金额可登记退付。
        </p>
        <SheetForm
          initialValues={{
            amount: '',
            type: ['SUPPLEMENT'],
          }}
          onFinish={submit}
          submitAction={
            <Button
              size="small"
              color="primary"
              type="submit"
              loading={pending}
              disabled={pending}
            >
              <BillOutline aria-hidden="true" />
              确认开具差额单
            </Button>
          }
        >
          <Form.Item name="type" label="调整类型" rules={[{ required: true }]}>
            <Selector
              className={fieldStyles.fieldSelector}
              options={billDifferenceOptions}
            />
          </Form.Item>
          <Form.Item
            name="amount"
            label="本次差额（元）"
            rules={[amountRule(0.01), { required: true }]}
          >
            <Input
              className={fieldStyles.fieldInput}

              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item
            name="reason"
            label="调整原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              placeholder="说明调整原因"
              maxLength={1000}
            />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
