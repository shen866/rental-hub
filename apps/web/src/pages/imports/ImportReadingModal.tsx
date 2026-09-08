import {
  App,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMeterReadingsControllerListQueryKey,
  useImportsControllerAddReading,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import type { HandoverLease } from './LeaseHandoverDrawer';

/** 当前租约内补录历史读数，填写后仍由用户明确选择已结算起算点。 */
export function ImportReadingModal({
  lease,
  onClose,
}: {
  lease: HandoverLease;
  onClose: () => void;
}) {
  const [form] = Form.useForm<{
    readingDate: Dayjs;
    waterValue?: number;
    powerValue?: number;
    waterMeterCode?: string;
    powerMeterCode?: string;
  }>();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const mutation = useImportsControllerAddReading({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({
          queryKey: getMeterReadingsControllerListQueryKey(),
        });
        message.success('读数已保存，请选择对应的已结算起算读数');
        onClose();
      },
      onError: showError,
    },
  });
  const save = async () => {
    try {
      const values = await form.validateFields();
      if (values.waterValue == null && values.powerValue == null) {
        message.warning('请至少填写一项水表或电表读数');
        return;
      }
      mutation.mutate({
        leaseId: lease.id,
        data: {
          ...values,
          waterValue: values.waterValue ?? undefined,
          powerValue: values.powerValue ?? undefined,
          readingDate: values.readingDate.format('YYYY-MM-DD'),
        },
      });
    } catch {
      /* 表单就地展示错误。 */
    }
  };
  return (
    <Modal
      open
      title="补录历史水电读数"
      okText="保存读数"
      confirmLoading={mutation.isPending}
      onCancel={() => !mutation.isPending && onClose()}
      onOk={() => void save()}
    >
      <Typography.Paragraph type="secondary">
        日期须在起租日至开始管理日前一日之间。只填写已有读数，空白不会补零。保存读数不代表已经确认结算。
      </Typography.Paragraph>
      <Form form={form} layout="vertical">
        <Form.Item
          name="readingDate"
          label="读数日期"
          rules={[{ required: true, message: '请选择读数日期' }]}
        >
          <DatePicker
            disabledDate={(date) =>
              date.isBefore(dayjs(lease.startDate), 'day') ||
              !date.isBefore(dayjs(lease.importHandover?.takeoverDate), 'day')
            }
          />
        </Form.Item>
        {(['water', 'power'] as const).map((prefix) => (
          <div key={prefix}>
            <Form.Item
              name={`${prefix}Value`}
              label={`${prefix === 'water' ? '水' : '电'}表读数`}
            >
              <InputNumber min={0} max={9999999999} precision={2} />
            </Form.Item>
            <Form.Item
              name={`${prefix}MeterCode`}
              label={`${prefix === 'water' ? '水' : '电'}表编号（多表时填写）`}
            >
              <Input maxLength={100} />
            </Form.Item>
          </div>
        ))}
      </Form>
    </Modal>
  );
}
