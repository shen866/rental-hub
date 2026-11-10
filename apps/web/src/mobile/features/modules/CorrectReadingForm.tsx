import { Form, Input, TextArea, Toast } from 'antd-mobile';
import {
  useMasterMeterReadingsControllerCorrect,
  useMeterReadingsControllerCorrect,
  type MeterReadingResponseDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';

type CorrectDraft = { month: string; value?: number | null; reason: string };

/** 更正单条读数并提交原因，账单或应付重算结果由对应后端接口返回。 */
export default function CorrectReadingForm({
  reading,
  master,
  onClose,
  onSaved,
}: {
  reading: MeterReadingResponseDto | null;
  master: boolean;
  onClose: () => void;
  onSaved: (message?: string) => void;
}) {
  const [form] = Form.useForm<CorrectDraft>();
  const room = useMeterReadingsControllerCorrect({
    mutation: {
      onSuccess(response) {
        const count =
          response.data && 'recalculatedBillIds' in response.data
            ? response.data.recalculatedBillIds.length
            : 0;
        Toast.show(`读数已更正，重算 ${count} 张账单`);
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const total = useMasterMeterReadingsControllerCorrect({
    mutation: {
      onSuccess(response) {
        const count =
          response.data && 'recalculatedExpenseIds' in response.data
            ? response.data.recalculatedExpenseIds.length
            : 0;
        Toast.show(`总表读数已更正，重算 ${count} 笔应付`);
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <FormSheet
      open={!!reading}
      form={form}
      title="更正读数"
      submitText="确认更正"
      loading={room.isPending || total.isPending}
      onClose={onClose}
    >
      {reading && (
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            month: reading.month.slice(0, 7),
            value: reading.value,
            reason: '',
          }}
          onFinish={(values: CorrectDraft) => {
            const data = {
              month: values.month,
              value: values.value ?? 0,
              reason: values.reason.trim(),
            };
            if (master) total.mutate({ readingId: reading.id, data });
            else room.mutate({ id: reading.id, data });
          }}
        >
          <p>更正会保留原值并触发后端重算，不能用前端金额替代重算结果。</p>
          <Form.Item
            name="month"
            label="归属月份"
            rules={[{ required: true, pattern: /^\d{4}-(0[1-9]|1[0-2])$/ }]}
          >
            <Input type="month" />
          </Form.Item>
          <Form.Item name="value" label="表盘读数" rules={[{ required: true }]}>
            <NumberInput min={0} />
          </Form.Item>
          <Form.Item
            name="reason"
            label="更正原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <TextArea rows={3} maxLength={200} />
          </Form.Item>
        </Form>
      )}
    </FormSheet>
  );
}
