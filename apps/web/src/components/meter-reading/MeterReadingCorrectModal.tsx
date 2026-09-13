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
import { formatDateTime } from '../../lib/format';
import {
  buildReadingCorrection,
  type MergedReadingRow,
  type ReadingCorrectionItem,
  type ReadingCorrectionValues,
} from '../../lib/meter-reading';

interface MeterReadingCorrectModalProps {
  open: boolean;
  title: string;
  /** 被更正的历史读数行（同一天的水/电合并行） */
  row: MergedReadingRow | null;
  confirmLoading: boolean;
  onCancel: () => void;
  onSubmit: (items: ReadingCorrectionItem[], reason: string) => void;
}

/**
 * 抄表读数更正弹窗（房间分表）：改表盘读数/抄表日期并必填原因，
 * 只提交实际改动的读数；提交后由后端留痕并重算受影响账单。
 */
export function MeterReadingCorrectModal({
  open,
  title,
  row,
  confirmLoading,
  onCancel,
  onSubmit,
}: MeterReadingCorrectModalProps) {
  const [form] = Form.useForm<ReadingCorrectionValues>();
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    if (!open || !row) return;
    form.setFieldsValue({
      readingDate: dayjs(row.readingDate),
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
        <Descriptions.Item label="原抄表日期">
          {formatDateTime(row?.readingDate)}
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
        title="更正会重算该房间受影响的账单（含已收款、已退租结算的账单），账单状态随之回写；更正原因与改前数值会留痕，不可撤销。"
      />
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        onValuesChange={handleValuesChange}
        style={{ marginTop: 16 }}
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
          未改动的读数不会提交；日期改动会同时作用于当天的水电读数。
        </Typography.Text>
      </Form>
    </Modal>
  );
}
