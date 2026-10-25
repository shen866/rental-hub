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
import { ListState, Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { date, errorMessage, money } from '../../lib/format';
import ModuleLayout from './ModuleLayout';

type CheckoutDraft = {
  damage: string;
  water: string;
  power: string;
  note: string;
  rentSettlementMode: SettleCheckoutDtoRentSettlementMode;
  dailyRent: string;
  dailyRentStartDate: string;
  refundMethod: SettleCheckoutDtoRefundMethod;
};

const createDraft = (checkout: Checkout): CheckoutDraft => ({
  damage: String(checkout.damageDeduction),
  water: String(checkout.finalWaterReading ?? ''),
  power: String(checkout.finalPowerReading ?? ''),
  note: checkout.inspectionNote ?? '',
  rentSettlementMode: 'MONTHLY',
  dailyRent: '',
  dailyRentStartDate: '',
  refundMethod: 'BANK_TRANSFER',
});

const checkoutStatus = {
  INSPECTED: '待结算',
  SETTLED: '已结算',
  VOID: '已作废',
} as const;

export default function CheckoutsPage() {
  const navigate = useNavigate();
  const { checkouts, loading, refresh } = useRentalData();
  const [drafts, setDrafts] = useState<Record<string, CheckoutDraft>>({});
  const [results, setResults] = useState<
    Record<string, TerminateLeaseResultDto>
  >({});
  const settle = useCheckoutsControllerSettle({
    mutation: {
      onSuccess(response, variables) {
        const result = response.data as unknown as TerminateLeaseResultDto;
        setResults((current) => ({ ...current, [variables.id]: result }));
        Toast.show('退租结算已完成');
        void refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  /** 校验结算输入并提交，最终金额完全以后端结算结果为准。 */
  const submit = async (checkout: Checkout) => {
    const draft = drafts[checkout.id] ?? createDraft(checkout);
    const damage = Number(draft.damage);
    const dailyRent = Number(draft.dailyRent);
    const water = draft.water === '' ? undefined : Number(draft.water);
    const power = draft.power === '' ? undefined : Number(draft.power);
    if (!Number.isFinite(damage) || damage < 0) {
      Toast.show('定损扣款须为不小于 0 的数字');
      return;
    }
    if (
      [water, power].some(
        (value) =>
          value !== undefined && (!Number.isFinite(value) || value < 0),
      )
    ) {
      Toast.show('终表读数须为不小于 0 的数字');
      return;
    }
    if (
      draft.rentSettlementMode === 'DAILY' &&
      (!Number.isFinite(dailyRent) || dailyRent <= 0)
    ) {
      Toast.show('按日结算须填写大于 0 的独立日租金');
      return;
    }
    if (
      !(await Dialog.confirm({
        title: '确认退租结算',
        content:
          '租金、水电、定损和押金将由后端统一轧差，提交后以结算结果为准。',
      }))
    )
      return;

    settle.mutate({
      id: checkout.id,
      data: {
        inspectionNote: draft.note || undefined,
        damageDeduction: damage,
        finalWaterReading: water,
        finalPowerReading: power,
        rentSettlementMode: draft.rentSettlementMode,
        dailyRent: draft.rentSettlementMode === 'DAILY' ? dailyRent : undefined,
        dailyRentStartDate:
          draft.rentSettlementMode === 'DAILY' && draft.dailyRentStartDate
            ? draft.dailyRentStartDate
            : undefined,
        refundMethod: draft.refundMethod,
      },
    });
  };

  const updateDraft = (
    checkout: Checkout,
    draft: CheckoutDraft,
    patch: Partial<CheckoutDraft>,
  ) => {
    setDrafts((current) => ({
      ...current,
      [checkout.id]: { ...draft, ...patch },
    }));
  };
  const tenantCheckouts = checkouts.filter((item) => item.lease);
  const pendingCount = checkouts.filter(
    (item) => item.status === 'INSPECTED',
  ).length;

  return (
    <ModuleLayout
      title="退租验收"
      eyebrow="CHECKOUT"
      heading={`${pendingCount} 项退租待处理`}
      description="验收、定损、终表、租金结算和押金退付在同一流程完成。"
    >
      <section className="checkout-list">
        <ListState loading={loading} empty={!tenantCheckouts.length} />
        {tenantCheckouts.map((checkout) => {
          const lease = checkout.lease;
          const deposit = lease.deposits.reduce(
            (sum, item) =>
              sum + item.paidAmount - item.deductedAmount - item.refundedAmount,
            0,
          );
          const draft = drafts[checkout.id] ?? createDraft(checkout);
          const result = results[checkout.id];
          return (
            <div className="checkout-card" key={checkout.id}>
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
              {checkout.status === 'INSPECTED' && (
                <Form layout="vertical">
                  <Form.Item label="租金结算方式">
                    <Selector
                      options={[
                        { label: '完整月租（不退）', value: 'MONTHLY' },
                        { label: '转日租多退少补', value: 'DAILY' },
                      ]}
                      value={[draft.rentSettlementMode]}
                      onChange={(value) =>
                        updateDraft(checkout, draft, {
                          rentSettlementMode:
                            value[0] === 'DAILY' ? 'DAILY' : 'MONTHLY',
                        })
                      }
                    />
                  </Form.Item>
                  {draft.rentSettlementMode === 'DAILY' && (
                    <div className="form-two">
                      <Form.Item label="独立日租金（元/天）">
                        <Input
                          type="number"
                          value={draft.dailyRent}
                          onChange={(dailyRent) =>
                            updateDraft(checkout, draft, { dailyRent })
                          }
                        />
                      </Form.Item>
                      <Form.Item label="转日租起始日（选填）">
                        <Input
                          type="date"
                          value={draft.dailyRentStartDate}
                          onChange={(dailyRentStartDate) =>
                            updateDraft(checkout, draft, { dailyRentStartDate })
                          }
                        />
                      </Form.Item>
                    </div>
                  )}
                  <Form.Item label="定损扣款">
                    <Input
                      type="number"
                      value={draft.damage}
                      onChange={(damage) =>
                        updateDraft(checkout, draft, { damage })
                      }
                    />
                  </Form.Item>
                  <div className="form-two">
                    <Form.Item label="终表水读数">
                      <Input
                        type="number"
                        value={draft.water}
                        onChange={(water) =>
                          updateDraft(checkout, draft, { water })
                        }
                      />
                    </Form.Item>
                    <Form.Item label="终表电读数">
                      <Input
                        type="number"
                        value={draft.power}
                        onChange={(power) =>
                          updateDraft(checkout, draft, { power })
                        }
                      />
                    </Form.Item>
                  </div>
                  <Form.Item label="押金退付方式">
                    <Selector
                      options={[
                        { label: '银行转账', value: 'BANK_TRANSFER' },
                        { label: '微信支付', value: 'WECHAT' },
                        { label: '支付宝', value: 'ALIPAY' },
                        { label: '现金', value: 'CASH' },
                        { label: '其他', value: 'OTHER' },
                      ]}
                      value={[draft.refundMethod]}
                      onChange={(value) =>
                        updateDraft(checkout, draft, {
                          refundMethod: value[0] ?? 'BANK_TRANSFER',
                        })
                      }
                    />
                  </Form.Item>
                  <Form.Item label="验收说明">
                    <TextArea
                      value={draft.note}
                      onChange={(note) =>
                        updateDraft(checkout, draft, { note })
                      }
                      placeholder="选填"
                    />
                  </Form.Item>
                </Form>
              )}
              {checkout.status === 'INSPECTED' && (
                <Button
                  block
                  color="primary"
                  loading={
                    settle.isPending && settle.variables?.id === checkout.id
                  }
                  disabled={settle.isPending}
                  onClick={() => void submit(checkout)}
                >
                  办理验收结算
                </Button>
              )}
              {result && (
                <section
                  className="settlement-preview"
                  aria-label="后端结算结果"
                >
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
                      onClick={() =>
                        void navigate(`/bills/${result.settlementBillId}`)
                      }
                    >
                      查看结算账单
                    </Button>
                  )}
                </section>
              )}
            </div>
          );
        })}
      </section>
    </ModuleLayout>
  );
}
