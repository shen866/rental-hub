import { DatePicker, Form, Input, InputNumber, Modal, Typography } from 'antd';
import dayjs from 'dayjs';
import {
  buildReadingPayload,
  readingRegressionWarning,
  type MeterReadingFormValues,
  type MeterReadingPayload,
} from '../../lib/meter-reading';
import { MeterTransitionFields } from '../MeterTransitionFields';

interface MeterReadingRecordModalProps {
  open: boolean;
  title: string;
  confirmLoading: boolean;
  lastWaterValue?: number | null;
  lastPowerValue?: number | null;
  /** 追加在「上次读数」说明后的提示文案 */
  descriptionSuffix?: string;
  onCancel: () => void;
  onSubmit: (payload: MeterReadingPayload) => void;
}

/** 抄表录入弹窗（房间分表 / 公寓总表共用）：表单自管，提交时回传组装好的载荷 */
export function MeterReadingRecordModal({
  open,
  title,
  confirmLoading,
  lastWaterValue,
  lastPowerValue,
  descriptionSuffix,
  onCancel,
  onSubmit,
}: MeterReadingRecordModalProps) {
  const [form] = Form.useForm<MeterReadingFormValues>();

  const handleOk = async () => {
    const values = await form.validateFields();
    onSubmit(buildReadingPayload(values));
  };

  return (
    <Modal
      title={title}
      open={open}
      onOk={() => void handleOk()}
      onCancel={onCancel}
      confirmLoading={confirmLoading}
      destroyOnHidden
      okText="提交"
      cancelText="取消"
    >
      <Typography.Paragraph type="secondary" style={{ marginBottom: 16 }}>
        上次读数：水表 {lastWaterValue ?? '-'} / 电表 {lastPowerValue ?? '-'}
        {descriptionSuffix}
      </Typography.Paragraph>
      <Form<MeterReadingFormValues>
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={{
          readingDate: dayjs(),
          waterValue: lastWaterValue ?? undefined,
          powerValue: lastPowerValue ?? undefined,
        }}
      >
        <Form.Item
          name="readingDate"
          label="抄表日期"
          rules={[{ required: true, message: '请选择抄表日期' }]}
        >
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="waterValue"
          label="水表读数"
          rules={[
            { required: true, message: '请输入水表读数' },
            readingRegressionWarning('水表', lastWaterValue),
          ]}
        >
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="powerValue"
          label="电表读数"
          rules={[
            { required: true, message: '请输入电表读数' },
            readingRegressionWarning('电表', lastPowerValue),
          ]}
        >
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <MeterTransitionFields name="waterTransition" label="水表" />
        <MeterTransitionFields name="powerTransition" label="电表" />
        <Form.Item name="note" label="备注">
          <Input.TextArea rows={2} placeholder="选填" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
