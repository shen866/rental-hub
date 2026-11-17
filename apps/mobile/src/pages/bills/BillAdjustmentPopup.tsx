import { Button, Form, Popup, Toast } from 'antd-mobile';
import { invalidateBillQueries } from './invalidate-bill-queries';
import { Input } from '../../components/FieldControls';
import { useQueryClient } from '@tanstack/react-query';
import {
  useBillsControllerAdjust,
  type BillDetailResponseDto,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import popupStyles from '../../styles/popup.module.css';

export default function BillAdjustmentPopup({
  bill,
  visible,
  onClose,
  onChanged,
}: {
  bill: BillDetailResponseDto;
  visible: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const adjustment = useBillsControllerAdjust({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '账单金额调整已保存' });
        onClose();
        onChanged();
        await invalidateBillQueries(queryClient);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const submit = (values: Record<string, string> & { reason: string }) => {
    adjustment.mutate({
      id: bill.id,
      data: {
        revision: bill.revision,
        reason: values.reason.trim(),
        items: bill.items.map((item) => ({
          itemId: item.id,
          amount: Number(values[item.id]),
        })),
      },
    });
  };

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>调整账单金额</h2>
        <p className={popupStyles.popupSubtitle}>
          调整会保留历史记录；若已收金额超过调整后应收，后端会按规则生成待退义务。
        </p>
        <Form
          initialValues={Object.fromEntries(
            bill.items.map((item) => [item.id, String(item.amount)]),
          )}
          onFinish={submit}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={adjustment.isPending}
              disabled={adjustment.isPending}
            >
              保存调整
            </Button>
          }
        >
          {bill.items.map((item) => (
            <Form.Item
              key={item.id}
              name={item.id}
              label={item.name}
              rules={[{ required: true }]}
            >
              <Input type="number" inputMode="decimal" min={0} />
            </Form.Item>
          ))}
          <Form.Item
            name="reason"
            label="调整原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input placeholder="说明调整原因" maxLength={1000} />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
