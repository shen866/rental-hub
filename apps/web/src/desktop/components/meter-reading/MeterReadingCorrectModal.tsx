import { useEffect, useState } from 'react';
import {
  Alert,
  DatePicker,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { formatDateTime, formatMonth } from '../../lib/format';
import {
  buildReadingCorrection,
  type MergedReadingRow,
  type ReadingCorrectionItem,
  type ReadingCorrectionValues,
} from '../../lib/meter-reading';

interface MeterReadingCorrectModalProps {
  open: boolean;
  title: string;
  /** 被更正的历史读数行（同月的水/电合并行） */
  row: MergedReadingRow | null;
  confirmLoading: boolean;
  scope?: 'room' | 'master';
  onCancel: () => void;
  onSubmit: (items: ReadingCorrectionItem[], reason: string) => void;
}

/**
 * 抄表读数更正弹窗（房间分表）：改表盘读数/归属月份并必填原因，
 * 只提交实际改动的读数；提交后由后端留痕并重算受影响账单。
 */
export function MeterReadingCorrectModal({
  open,
  title,
  row,
  confirmLoading,
  scope = 'room',
  onCancel,
  onSubmit,
}: MeterReadingCorrectModalProps) {
  const [form] = Form.useForm<ReadingCorrectionValues>();
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    if (!open || !row) return;
    form.setFieldsValue({
      month: dayjs(row.month),
      waterValue: row.waterValue,
      powerValue: row.powerValue,
      reason: '',
    });
    setChanged(false);
  }, [open, row, form]);

  const handleValuesChange = () => {
    if (!row) return;
    setChanged(buildReadingCorrection(row, form.getFieldsValue()).length > 0);
  };

  const handleOk = () => {
    void form
      .validateFields()
      .then((values) => {
        if (!row) return;
        onSubmit(buildReadingCorrection(row, values), values.reason);
      })
      .catch(() => undefined);
  };

  return (
    <Modal
      title={title}
      open={open}
      onOk={handleOk}
      onCancel={onCancel}
      confirmLoading={confirmLoading}
      okButtonProps={{ disabled: !changed }}
      destroyOnHidden
      okText="提交更正"
      cancelText="取消"
    >
      <Descriptions
        column={1}
        bordered
        size="small"
        style={{ marginBottom: 16 }}
      >
        <Descriptions.Item label="原月份">
          {formatMonth(row?.month)}
        </Descriptions.Item>
        <Descriptions.Item label="原水表读数">
          {row?.waterValue ?? '-'}
        </Descriptions.Item>
        <Descriptions.Item label="原电表读数">
          {row?.powerValue ?? '-'}
        </Descriptions.Item>
        {row?.correctedAt && (
          <Descriptions.Item label="上次更正">
            {formatDateTime(row.correctedAt)}
          </Descriptions.Item>
        )}
      </Descriptions>
      <Alert
        type="warning"
        showIcon
        title={
          scope === 'master'
            ? '更正将保留原读数与原因，用于总表对账。'
            : '更正会重新核算受影响的水电费用，保留更正原因与原读数。'
        }
      />
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        onValuesChange={handleValuesChange}
        style={{ marginTop: 16 }}
      >
        <Form.Item
          name="month"
          label="归属月份"
          rules={[{ required: true, message: '请选择归属月份' }]}
        >
          <DatePicker picker="month" style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="waterValue"
          label="水表读数"
          rules={
            row?.waterReadingId
              ? [{ required: true, message: '请输入水表读数' }]
              : undefined
          }
        >
          <InputNumber
            min={0}
            precision={2}
            disabled={!row?.waterReadingId}
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item
          name="powerValue"
          label="电表读数"
          rules={
            row?.powerReadingId
              ? [{ required: true, message: '请输入电表读数' }]
              : undefined
          }
        >
          <InputNumber
            min={0}
            precision={2}
            disabled={!row?.powerReadingId}
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item
          name="reason"
          label="更正原因"
          rules={[{ required: true, message: '请填写更正原因' }]}
        >
          <Input.TextArea
            rows={2}
            maxLength={200}
            showCount
            placeholder="例如：电表末位多录一个 0，实际读数 1234"
          />
        </Form.Item>
        <Typography.Text type="secondary">
          {scope === 'master'
            ? '月份与读数的更正仅作用于所选总表记录。'
            : '月份改动会同时作用于当月已录入的水电读数。'}
        </Typography.Text>
      </Form>
    </Modal>
  );
}
