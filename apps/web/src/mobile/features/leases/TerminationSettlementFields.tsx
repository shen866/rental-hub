import { Form, Input, Selector } from 'antd-mobile';
import NumberInput from '../../components/NumberInput';
import type { SettlementDraft } from './settlement-form';
import {
  nonNegativeNumber,
  positiveNumber,
  required,
  selectorValueProps,
} from '../../lib/validation';

const paymentOptions = [
  { value: 'BANK_TRANSFER', label: '银行转账' },
  { value: 'WECHAT', label: '微信' },
  { value: 'ALIPAY', label: '支付宝' },
  { value: 'CASH', label: '现金' },
];

/** 移动端退租与换房共用的现场结算字段。 */
export default function TerminationSettlementFields({
  showRefund = false,
}: {
  showRefund?: boolean;
}) {
  const rentSettlementMode = Form.useWatch(
    (values: SettlementDraft) => values.rentSettlementMode,
  );

  return (
    <>
      <Form.Item
        name="rentSettlementMode"
        label="租金结算方式"
        rules={[required('请选择租金结算方式')]}
        {...selectorValueProps}
      >
        <Selector
          className="soft-selector"
          options={[
            { value: 'MONTHLY', label: '完整月租' },
            { value: 'DAILY', label: '独立日租' },
          ]}
        />
      </Form.Item>
      {rentSettlementMode === 'DAILY' && (
        <div className="form-two">
          <Form.Item
            name="dailyRent"
            label="独立日租金"
            rules={[
              required('请输入独立日租金'),
              positiveNumber('日租金须大于 0'),
            ]}
          >
            <NumberInput ariaLabel="独立日租金" />
          </Form.Item>
          <Form.Item name="dailyRentStartDate" label="转日租起始日">
            <Input type="date" />
          </Form.Item>
        </div>
      )}
      <Form.Item
        name="damageDeduction"
        label="定损扣款"
        rules={[nonNegativeNumber('定损扣款不能小于 0')]}
      >
        <NumberInput ariaLabel="定损扣款" />
      </Form.Item>
      <Form.Item name="paymentAmount" label="本次补收金额（正数净额必填）">
        <NumberInput ariaLabel="本次补收金额" min={0.01} />
      </Form.Item>
      <Form.Item name="paymentMethod" label="补收方式" {...selectorValueProps}>
        <Selector className="soft-selector" options={paymentOptions} />
      </Form.Item>
      <div className="form-two">
        <Form.Item
          name="finalWaterReading"
          label="终表水表读数"
          rules={[nonNegativeNumber('读数不能小于 0')]}
        >
          <NumberInput ariaLabel="终表水表读数" />
        </Form.Item>
        <Form.Item
          name="finalPowerReading"
          label="终表电表读数"
          rules={[nonNegativeNumber('读数不能小于 0')]}
        >
          <NumberInput ariaLabel="终表电表读数" />
        </Form.Item>
      </div>
      <Form.Item name="inspectionNote" label="验收说明">
        <Input maxLength={500} placeholder="选填" />
      </Form.Item>
      {showRefund && (
        <Form.Item
          name="refundMethod"
          label="结算净退付方式"
          {...selectorValueProps}
        >
          <Selector className="soft-selector" options={paymentOptions} />
        </Form.Item>
      )}
    </>
  );
}
