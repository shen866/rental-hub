import { usePermission } from '../../../auth/AuthContext';
import CheckoutExtraFeeFields from './CheckoutExtraFeeFields';
import { Alert, Form, Input, InputNumber, Select, Space } from 'antd';
import type { Dayjs } from 'dayjs';
import { enumOptions, PAYMENT_METHOD } from '../../../constants/enums';
import RentSettlementFields from '../../leases/RentSettlementFields';

/** 退租与换房共用的现场验收、租金结算和收退字段。 */
export default function TenantSettlementFields({
  leaseStartDate,
  terminateDate,
  refundLabel = '押金及净退付方式',
  allowDaily = true,
}: {
  leaseStartDate: string;
  terminateDate: Dayjs;
  refundLabel?: string;
  allowDaily?: boolean;
}) {
  const has = usePermission();
  return (
    <>
      <Alert
        type="warning"
        showIcon
        message="退租必须现场结清"
        description="历史周期欠款会先由系统拦截；本次轧差为补收时必须全额登记收款，为退付时必须登记退付方式。"
        style={{ marginBottom: 16 }}
      />
      <RentSettlementFields
        allowDaily={allowDaily}
        startDate={leaseStartDate}
        terminateDate={terminateDate}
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
      <CheckoutExtraFeeFields />
      <Form.Item name="inspectionNote" label="验收说明">
        <Input.TextArea rows={2} placeholder="请输入房屋验收情况" />
      </Form.Item>
      <Space size={16} wrap>
        {has('payment:collect') && (
          <>
            <Form.Item
              name="paymentAmount"
              label="本次补收金额（正数净额必填）"
            >
              <InputNumber min={0.01} precision={2} style={{ width: 200 }} />
            </Form.Item>
            <Form.Item name="paymentMethod" label="补收方式">
              <Select
                allowClear
                options={enumOptions(PAYMENT_METHOD)}
                style={{ width: 200 }}
              />
            </Form.Item>
          </>
        )}
        {has('payment:refund') && (
          <Form.Item
            name="refundMethod"
            label={refundLabel}
            extra="存在退付时必填"
          >
            <Select
              allowClear
              options={enumOptions(PAYMENT_METHOD)}
              style={{ width: 200 }}
            />
          </Form.Item>
        )}
      </Space>
    </>
  );
}
