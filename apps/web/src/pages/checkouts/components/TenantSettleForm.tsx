import { Button, Form, Input, InputNumber, Select, Space } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { SettleCheckoutDto } from '@rental-hub/api-client';
import { enumOptions, PAYMENT_METHOD } from '../../../constants/enums';
import RentSettlementFields from '../../leases/RentSettlementFields';

export interface SettleFormValues {
  rentSettlementMode?: SettleCheckoutDto['rentSettlementMode'];
  dailyRent?: number;
  dailyRentStartDate?: Dayjs;
  finalWaterReading?: number;
  finalPowerReading?: number;
  damageDeduction?: number;
  inspectionNote?: string;
  refundMethod?: string;
}

interface TenantSettleFormProps {
  leaseStartDate: string;
  terminateDate: string | null | undefined;
  confirmLoading: boolean;
  onSubmit: (dto: SettleCheckoutDto) => void;
}

/**
 * 办理退租结算表单（两阶段流程的第二阶段）：
 * 租金结算方式 / 终表读数（尾期水电实算）/ 验收定损 / 押金退付方式，
 * 提交后生成轧差结算账单并完成收退结算。退租日期与发起方式以发起退租时为准。
 */
export default function TenantSettleForm({
  leaseStartDate,
  terminateDate,
  confirmLoading,
  onSubmit,
}: TenantSettleFormProps) {
  const [form] = Form.useForm<SettleFormValues>();
  const terminateDay = terminateDate ? dayjs(terminateDate) : dayjs();

  const handleFinish = (values: SettleFormValues) => {
    onSubmit({
      rentSettlementMode: values.rentSettlementMode ?? 'MONTHLY',
      ...(values.rentSettlementMode === 'DAILY'
        ? {
            dailyRent: values.dailyRent,
            dailyRentStartDate: values.dailyRentStartDate?.format('YYYY-MM-DD'),
          }
        : {}),
      ...(values.finalWaterReading !== undefined &&
      values.finalWaterReading !== null
        ? { finalWaterReading: values.finalWaterReading }
        : {}),
      ...(values.finalPowerReading !== undefined &&
      values.finalPowerReading !== null
        ? { finalPowerReading: values.finalPowerReading }
        : {}),
      ...(values.damageDeduction !== undefined &&
      values.damageDeduction !== null
        ? { damageDeduction: values.damageDeduction }
        : {}),
      ...(values.inspectionNote
        ? { inspectionNote: values.inspectionNote }
        : {}),
      ...(values.refundMethod
        ? {
            refundMethod:
              values.refundMethod as SettleCheckoutDto['refundMethod'],
          }
        : {}),
    });
  };

  return (
    <Form<SettleFormValues>
      form={form}
      layout="vertical"
      preserve={false}
      onFinish={handleFinish}
    >
      <RentSettlementFields
        startDate={leaseStartDate}
        terminateDate={terminateDay}
      />
      <Space size={16} wrap>
        <Form.Item name="finalWaterReading" label="终表水表读数（可选）">
          <InputNumber min={0} precision={2} style={{ width: 160 }} />
        </Form.Item>
        <Form.Item name="finalPowerReading" label="终表电表读数（可选）">
          <InputNumber min={0} precision={2} style={{ width: 160 }} />
        </Form.Item>
        <Form.Item name="damageDeduction" label="损坏扣款（定损，可选）">
          <InputNumber min={0} precision={2} style={{ width: 160 }} />
        </Form.Item>
      </Space>
      <Form.Item name="inspectionNote" label="验收说明">
        <Input.TextArea rows={2} placeholder="请输入房屋验收情况" />
      </Form.Item>
      <Form.Item
        name="refundMethod"
        label="押金退付方式"
        extra="有应退押金时按此方式登记退付；缺省银行转账"
      >
        <Select
          allowClear
          options={enumOptions(PAYMENT_METHOD)}
          placeholder="缺省银行转账"
          style={{ maxWidth: 320 }}
        />
      </Form.Item>
      <Form.Item style={{ marginBottom: 0 }}>
        <Button type="primary" htmlType="submit" loading={confirmLoading}>
          ✓ 提交结算
        </Button>
      </Form.Item>
    </Form>
  );
}
