import {
  Button,
  Dialog,
  Form,
  Input,
  Selector,
  TextArea,
  Toast,
} from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useCheckoutsControllerSettle,
  type Checkout,
  type SettleCheckoutDtoRefundMethod,
  type SettleCheckoutDtoRentSettlementMode,
  type TerminateLeaseResultDto,
} from '@rental-hub/api-client';
import NumberInput from '../../components/NumberInput';
import { Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { date, errorMessage, money } from '../../lib/format';
import {
  nonNegativeNumber,
  positiveNumber,
  required,
  selectorValueProps,
} from '../../lib/validation';

type CheckoutDraft = {
  damage: number | null;
  water: number | null;
  power: number | null;
  note: string;
  rentSettlementMode: SettleCheckoutDtoRentSettlementMode;
  dailyRent: number | null;
  dailyRentStartDate: string;
  refundMethod: SettleCheckoutDtoRefundMethod;
};

const createDraft = (checkout: Checkout): CheckoutDraft => ({
  damage: checkout.damageDeduction,
  water: checkout.finalWaterReading ?? null,
  power: checkout.finalPowerReading ?? null,
  note: checkout.inspectionNote ?? '',
  rentSettlementMode: 'MONTHLY',
  dailyRent: null,
  dailyRentStartDate: '',
  refundMethod: 'BANK_TRANSFER',
});

const checkoutStatus = {
  INSPECTED: '待结算',
  SETTLED: '已结算',
  VOID: '已作废',
} as const;

export default function CheckoutCard({
  checkout,
  depositBalance = 0,
}: {
  checkout: Checkout;
  depositBalance?: number;
}) {
  const navigate = useNavigate();
  const { refresh } = useRentalData();
  const [form] = Form.useForm<CheckoutDraft>();
  const [result, setResult] = useState<TerminateLeaseResultDto | null>(null);
  const rentSettlementMode = Form.useWatch('rentSettlementMode', form);
  const settle = useCheckoutsControllerSettle({
    mutation: {
      onSuccess(response) {
        setResult(response.data as unknown as TerminateLeaseResultDto);
        Toast.show('退租结算已完成');
        void refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const lease = checkout.lease;
  const deposit = depositBalance;

  const can = usePermission();
  const submit = async (draft: CheckoutDraft) => {
    const confirmed = await Dialog.confirm({
      title: '确认退租结算',
      content: '租金、水电、定损和押金将由后端统一轧差，提交后以结算结果为准。',
    });
    if (!confirmed) return;
    settle.mutate({
      id: checkout.id,
      data: {
        inspectionNote: draft.note.trim() || undefined,
        damageDeduction: draft.damage ?? undefined,
        finalWaterReading: draft.water ?? undefined,
        finalPowerReading: draft.power ?? undefined,
        rentSettlementMode: draft.rentSettlementMode,
        dailyRent:
          draft.rentSettlementMode === 'DAILY'
            ? (draft.dailyRent ?? undefined)
            : undefined,
        dailyRentStartDate:
          draft.rentSettlementMode === 'DAILY'
            ? draft.dailyRentStartDate || undefined
            : undefined,
        refundMethod: draft.refundMethod,
      },
    });
  };

  return (
    <div className="checkout-card">
      <div className="checkout-top">
        <h2>
          {lease.tenant.name} · {lease.room.roomNo}
        </h2>
        <Status>{checkoutStatus[checkout.status]}</Status>
      </div>
      <p>
        {lease.room.apartment.name} · 退租日期{' '}
        {date(checkout.terminateDate ?? lease.endDate)}
      </p>
      <div className="settlement-preview">
        <div>
          <span>当前押金余额</span>
          <b>{money(deposit)}</b>
        </div>
        <div>
          <span>已定损扣款</span>
          <b>{money(checkout.damageDeduction)}</b>
        </div>
      </div>
      {can(PERMISSIONS.leaseManage) && checkout.status === 'INSPECTED' && (
        <Form
          form={form}
          layout="vertical"
          initialValues={createDraft(checkout)}
          onFinish={(draft: CheckoutDraft) => void submit(draft)}
        >
          <Form.Item
            name="rentSettlementMode"
            label="租金结算方式"
            rules={[required('请选择租金结算方式')]}
            {...selectorValueProps}
          >
            <Selector
              className="soft-selector"
              options={[
                { label: '完整月租（不退）', value: 'MONTHLY' },
                { label: '转日租多退少补', value: 'DAILY' },
              ]}
            />
          </Form.Item>
          {rentSettlementMode === 'DAILY' && (
            <div className="form-two">
              <Form.Item
                name="dailyRent"
                label="独立日租金（元/天）"
                rules={[
                  required('请输入独立日租金'),
                  positiveNumber('日租金须大于 0'),
                ]}
              >
                <NumberInput ariaLabel={`${lease.room.roomNo}独立日租金`} />
              </Form.Item>
              <Form.Item name="dailyRentStartDate" label="转日租起始日（选填）">
                <Input type="date" />
              </Form.Item>
            </div>
          )}
          <Form.Item
            name="damage"
            label="定损扣款"
            rules={[nonNegativeNumber('定损扣款不能小于 0')]}
          >
            <NumberInput ariaLabel={`${lease.room.roomNo}定损扣款`} />
          </Form.Item>
          <div className="form-two">
            <Form.Item
              name="water"
              label="终表水读数"
              rules={[nonNegativeNumber('终表读数不能小于 0')]}
            >
              <NumberInput ariaLabel={`${lease.room.roomNo}终表水读数`} />
            </Form.Item>
            <Form.Item
              name="power"
              label="终表电读数"
              rules={[nonNegativeNumber('终表读数不能小于 0')]}
            >
              <NumberInput ariaLabel={`${lease.room.roomNo}终表电读数`} />
            </Form.Item>
          </div>
          <Form.Item
            name="refundMethod"
            label="押金退付方式"
            rules={[required('请选择押金退付方式')]}
            {...selectorValueProps}
          >
            <Selector
              className="soft-selector"
              options={[
                { label: '银行转账', value: 'BANK_TRANSFER' },
                { label: '微信支付', value: 'WECHAT' },
                { label: '支付宝', value: 'ALIPAY' },
                { label: '现金', value: 'CASH' },
                { label: '其他', value: 'OTHER' },
              ]}
            />
          </Form.Item>
          <Form.Item name="note" label="验收说明">
            <TextArea maxLength={500} placeholder="选填" />
          </Form.Item>
          <Button
            block
            color="primary"
            loading={settle.isPending}
            onClick={() => form.submit()}
          >
            办理验收结算
          </Button>
        </Form>
      )}
      {result && (
        <section className="settlement-preview" aria-label="后端结算结果">
          <div>
            <span>结算账单轧差净额</span>
            <strong>{money(result.settlementNetAmount)}</strong>
            <small>
              {result.settlementNetAmount >= 0
                ? '正数为租客补收'
                : '负数为退付租客'}
            </small>
          </div>
          <div>
            <span>退租后仍需收取</span>
            <b>{money(result.outstandingAmount)}</b>
          </div>
          <div>
            <span>租金调整 / 尾期水电</span>
            <b>
              {money(result.rentAdjustmentAmount)} /{' '}
              {money(result.utilityAmount)}
            </b>
          </div>
          <div>
            <span>定损 / 应退押金</span>
            <b>
              {money(result.damageAmount)} /{' '}
              {money(result.depositReturnedAmount)}
            </b>
          </div>
          {result.settlementBillId && (
            <Button
              fill="none"
              color="primary"
              onClick={() => void navigate(`/bills/${result.settlementBillId}`)}
            >
              查看结算账单
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
