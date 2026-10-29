import { DatePicker, Form, Input, Modal, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  buildReadingPayload,
  type MeterReadingFormValues,
  type MeterReadingPayload,
} from '../../lib/meter-reading';
import { formatMonth } from '../../lib/format';
import { MeterReadingFields } from '../MeterReadingFields';

interface MeterReadingRecordModalProps {
  open: boolean;
  title: string;
  confirmLoading: boolean;
  lastWaterValue?: number | null;
  lastPowerValue?: number | null;
  /** 下期已登记读数（正常抄表时本期不得大于它，换表/回零不校验） */
  nextWaterValue?: number | null;
  nextWaterMonth?: string | null;
  nextPowerValue?: number | null;
  nextPowerMonth?: string | null;
  /** 默认抄表月份（缺省当月；缺初始读数任务传起始月） */
  defaultMonth?: Dayjs;
  /** 追加在「上次读数」说明后的提示文案 */
  descriptionSuffix?: string;
  onCancel: () => void;
  onSubmit: (payload: MeterReadingPayload) => void;
}

/**
 * 抄表录入弹窗（房间分表 / 公寓总表共用）：表单自管，提交时回传组装好的载荷。
 * 上次读数仅作展示不回填；读数衔接默认正常抄表，换表/回零展开补充字段。
 * 存在下期已登记读数时提示本期上限，避免倒表顺序不合法。
 */
export function MeterReadingRecordModal({
  open,
  title,
  confirmLoading,
  lastWaterValue,
  lastPowerValue,
  nextWaterValue,
  nextWaterMonth,
  nextPowerValue,
  nextPowerMonth,
  defaultMonth,
  descriptionSuffix,
  onCancel,
  onSubmit,
}: MeterReadingRecordModalProps) {
  const [form] = Form.useForm<MeterReadingFormValues>();

  const handleOk = async () => {
    const values = await form.validateFields();
    onSubmit(buildReadingPayload(values));
  };

  const nextText = [
    nextWaterValue != null
      ? `水表 ${nextWaterValue}${nextWaterMonth ? `（${formatMonth(nextWaterMonth)}）` : ''}`
      : null,
    nextPowerValue != null
      ? `电表 ${nextPowerValue}${nextPowerMonth ? `（${formatMonth(nextPowerMonth)}）` : ''}`
      : null,
  ]
    .filter(Boolean)
    .join(' / ');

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
        {nextText ? `。下期已登记：${nextText}，本期读数不得大于下期` : ''}
      </Typography.Paragraph>
      <Form<MeterReadingFormValues>
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={{
          month: defaultMonth ?? dayjs(),
          waterTransition: { kind: 'NORMAL' },
          powerTransition: { kind: 'NORMAL' },
        }}
      >
        <Form.Item
          name="month"
          label="抄表月份"
          extra="读数归属的出账月份，可提前录入下月读数"
          rules={[{ required: true, message: '请选择抄表月份' }]}
        >
          <DatePicker picker="month" style={{ width: '100%' }} />
        </Form.Item>
        <MeterReadingFields
          meter="water"
          label="水表"
          lastValue={lastWaterValue}
          nextValue={nextWaterValue}
        />
        <MeterReadingFields
          meter="power"
          label="电表"
          lastValue={lastPowerValue}
          nextValue={nextPowerValue}
        />
        <Form.Item name="note" label="备注">
          <Input.TextArea rows={2} placeholder="选填" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
