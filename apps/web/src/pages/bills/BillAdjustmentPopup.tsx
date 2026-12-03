import { BillOutline } from 'antd-mobile-icons';
import { useRef } from 'react';
import { Input, Selector, Button, Form, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useBillsControllerAdjust,
  invalidateBillQueries,
  useBillsControllerCreateDifference,
  canCreateBillDifference,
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

/** 未结清单调整原额，已结清单追加关联差额单。 */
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
  const differenceMode = canCreateBillDifference(bill);
  const requestId = useRef(crypto.randomUUID());
  const handlers = {
    mutation: {
      onSuccess: async () => {
        Toast.show({
          icon: 'success',
          content: differenceMode
            ? '差额单已生成，请办理收款或退付'
            : '账单金额调整已保存',
        });
        requestId.current = crypto.randomUUID();
        onClose();
        await invalidateBillQueries(queryClient);
      },
      onError: (error: unknown) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  };
  const adjustment = useBillsControllerAdjust(handlers);
  const difference = useBillsControllerCreateDifference(handlers);
  const pending = adjustment.isPending || difference.isPending;
  /** 同一表单分别提交原单金额调整和已结清差额开单。 */
  const submit = (values: {
    amount: string;
    reason: string;
    type?: CreateBillDifferenceDtoType[];
  }) => {
    if (differenceMode) {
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
      return;
    }
    adjustment.mutate({
      id: bill.id,
      data: {
        revision: bill.revision,
        reason: values.reason.trim(),
        amount: Number(values.amount),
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
        title={differenceMode ? '开具差额调整单' : '调整账单金额'}
        onClose={pending ? undefined : onClose}
      >
        <p className={popupStyles.popupSubtitle}>
          {differenceMode
            ? `原单 ${bill.ref} 已结清，金额已锁定。补收生成待收单；减免、退款生成待退单，需另行登记实际退付。`
            : '调整保留历史记录；多收差额需另行登记退款。'}
        </p>
        <SheetForm
          initialValues={{
            amount: differenceMode ? '' : String(bill.totalAmount),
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
              {differenceMode ? '确认开具差额单' : '保存调整'}
            </Button>
          }
        >
          {differenceMode && (
            <Form.Item
              name="type"
              label="调整类型"
              rules={[{ required: true }]}
            >
              <Selector
                className={fieldStyles.fieldSelector}
                options={billDifferenceOptions}
              />
            </Form.Item>
          )}
          <Form.Item
            name="amount"
            label={differenceMode ? '本次差额（元）' : bill.name}
            rules={[amountRule(differenceMode ? 0.01 : 0), { required: true }]}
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
