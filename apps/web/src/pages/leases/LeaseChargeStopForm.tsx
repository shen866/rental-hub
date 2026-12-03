import { Button, Form, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLeaseChargesControllerStop,
  type LeaseCharge,
} from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import SheetForm from '../../components/SheetForm';
import SheetFormLayout from '../../components/SheetFormLayout';
import { getErrorMessage, today } from '../../lib/format';
import popupStyles from '../../styles/popup.module.css';

/** 最后使用日所在租赁月照常计费；尚未开始的预约可直接取消。 */
export default function LeaseChargeStopForm({
  leaseId,
  charge,
  endDate,
  onClose,
}: {
  leaseId: string;
  charge: LeaseCharge;
  endDate?: string;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const stop = useLeaseChargesControllerStop({
    mutation: {
      onSuccess: async () => {
        Toast.show('已保存');
        onClose();
        await client.invalidateQueries();
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  const pendingOpening = charge.startDate > today();
  function submit(stopDate: string) {
    stop.mutate({ leaseId, id: charge.id, data: { stopDate } });
  }
  return (
    <Popup
      visible
      onMaskClick={stop.isPending ? undefined : onClose}
      bodyClassName={popupStyles.bottomSheetBody}
    >
      <SheetFormLayout
        title={`停用${charge.name}`}
        onClose={stop.isPending ? undefined : onClose}
      >
        <SheetForm
          initialValues={{
            date:
              charge.stopDate ?? (pendingOpening ? charge.startDate : today()),
          }}
          onFinish={({ date }: { date: string }) => submit(date)}
          submitAction={
            <Button
              size="small"
              type="submit"
              color="primary"
              disabled={stop.isPending}
              loading={stop.isPending}
            >
              确认停用
            </Button>
          }
        >
          <Form.Item
            name="date"
            label="最后使用日"
            rules={[{ required: true }]}
            extra="最后使用日所在租赁月照常计费，从下个租赁月起停止收费。"
          >
            <DateField
              minDate={charge.startDate}
              maxDate={charge.stopDate ?? endDate}
            />
          </Form.Item>
          {pendingOpening && (
            <Button
              size="small"
              type="button"
              fill="outline"
              disabled={stop.isPending}
              onClick={() => submit(today())}
            >
              取消开通预约
            </Button>
          )}
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
