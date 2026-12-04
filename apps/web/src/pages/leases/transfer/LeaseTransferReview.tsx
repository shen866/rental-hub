import { Fragment } from 'react';
import { RightOutline } from 'antd-mobile-icons';
import { Form } from 'antd-mobile';
import type { TransferSettlementQuoteDto } from '@rental-hub/api-client';
import { formatMoney } from '../../../lib/format';
import PickerField from '../../../components/PickerField/PickerField';
import { paymentMethodLabels, rentCycleLabels } from '../../../lib/labels';
import type { TransferFormValues } from './LeaseTransferForm';
import LeaseTransferUtilities from './LeaseTransferUtilities';

/** 汇总已录入的两房交接事实、原房结算项目，再由经办人确认收退。 */
export default function LeaseTransferReview({
  quote,
  quoteFailed,
  permissionHint,
  values,
  priorRoom,
  targetRoom,
  oldEndDate,
  newStartDate,
  leaseId,
}: {
  quote?: TransferSettlementQuoteDto;
  quoteFailed: boolean;
  permissionHint: string;
  values: Partial<TransferFormValues>;
  priorRoom: string;
  targetRoom?: string;
  oldEndDate: string;
  newStartDate: string;
  leaseId: string;
}) {
  const charges = [
    { name: '协商换房费', amount: values.transferFeeAmount },
    { name: '损坏扣款', amount: values.damageDeduction },
    ...(values.extraFees ?? []),
  ].filter((item) => Number(item.amount) > 0);
  const hasKeyRefund = Number(values.keyRefundAmount) > 0;
  return (
    <>
      <div className="grid gap-3 [padding:0_var(--space-16)_var(--space-16)]">
        <section
          className="min-w-0 border border-solid border-line rounded-ui-card [overflow-wrap:anywhere]"
          aria-label="房间变更"
        >
          <div
            className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-3 items-center py-3 px-4
            [border-radius:var(--radius-card)_var(--radius-card)_0_0] bg-page [&_div]:grid [&_div]:gap-0.5
            [&_span]:text-muted [&_span]:text-ui-meta [&_span]:font-normal [&_svg]:text-muted
            [&_strong]:text-ui-body"
          >
            <div>
              <span>原房间</span>
              <strong>{priorRoom || '—'}</strong>
            </div>
            <RightOutline aria-label="换至" />
            <div>
              <span>新房间</span>
              <strong>{targetRoom ?? '—'}</strong>
            </div>
          </div>
          <dl
            className="[&_dt]:text-muted [&_dt]:text-ui-meta [&_dt]:font-normal grid grid-cols-[auto_minmax(0,1fr)] gap-y-2
            gap-x-3 items-baseline py-3 px-4 m-0 text-ui-secondary [&_dd]:m-0 [&_dd]:text-end
            [.scope-lease-transfer-form-handover_&]:[padding:0_0_var(--space-12)]"
          >
            <dt>换房交接日</dt>
            <dd>{newStartDate}</dd>
            <dt>旧房计租至</dt>
            <dd>{oldEndDate} · 已入住月份按整月结算</dd>
            <dt>新房租期</dt>
            <dd>
              {newStartDate} 至 {values.newEndDate}
            </dd>
            <dt>新房每期租金</dt>
            <dd>{formatMoney(Number(values.rentAmount))}</dd>
            <dt>新房约定押金</dt>
            <dd>{formatMoney(Number(values.roomDepositAmount))}</dd>
          </dl>
          <details
            className="scope-lease-transfer-form-handover my-0 mx-4 [border-top:1px_solid_var(--line)] [&_summary]:min-h-11
            [&_summary]:content-center [&_summary]:cursor-pointer [&_summary]:text-primary
            [&_summary]:text-ui-secondary"
          >
            <summary>交接明细</summary>
            <dl
              className="[&_dt]:text-muted [&_dt]:text-ui-meta [&_dt]:font-normal grid grid-cols-[auto_minmax(0,1fr)]
              gap-y-2 gap-x-3 items-baseline py-3 px-4 m-0 text-ui-secondary [&_dd]:m-0 [&_dd]:text-end
              [.scope-lease-transfer-form-handover_&]:[padding:0_0_var(--space-12)]"
            >
              <dt>自动续租</dt>
              <dd>{values.autoRenew ? '开启' : '关闭'}</dd>
              <dt>付款周期</dt>
              <dd>{rentCycleLabels[values.rentCycle?.[0] ?? ''] ?? '—'}</dd>
              <dt>交租日</dt>
              <dd>每月 {values.paymentDay} 日</dd>
              <dt>新房水电单价</dt>
              <dd>
                {values.waterUnitPrice} 元/吨 · {values.powerUnitPrice} 元/度
              </dd>
              <dt>新房水表起始</dt>
              <dd>{values.initialWaterReading ?? '—'} 吨</dd>
              <dt>新房电表起始</dt>
              <dd>{values.initialPowerReading ?? '—'} 度</dd>
              {values.fees?.map((fee) => (
                <Fragment key={fee.name}>
                  <dt>{fee.name}</dt>
                  <dd>{formatMoney(Number(fee.amount))} / 期</dd>
                </Fragment>
              ))}
              {values.returnedKeyCount && (
                <>
                  <dt>退还钥匙</dt>
                  <dd>{values.returnedKeyCount} 把</dd>
                </>
              )}
              {values.inspectionNote && (
                <>
                  <dt>原房验收说明</dt>
                  <dd>{values.inspectionNote}</dd>
                </>
              )}
            </dl>
          </details>
        </section>
        <LeaseTransferUtilities
          leaseId={leaseId}
          terminateDate={oldEndDate}
          water={values.finalWaterReading}
          power={values.finalPowerReading}
          review
        />
        {(charges.length > 0 ||
          hasKeyRefund ||
          !!quote?.rentAdjustmentAmount ||
          !!quote?.roomDepositDifference) && (
          <section
            className="min-w-0 border border-solid border-line rounded-ui-card [overflow-wrap:anywhere]
            [&_h3]:[padding:var(--space-12)_var(--space-16)_0]"
          >
            <h3>其他收退项目</h3>
            <dl
              className="[&_small]:text-muted [&_small]:text-ui-meta [&_small]:font-normal [&_dd]:m-0 [&_dd]:text-end m-0
              py-0 px-4 [&>div]:grid [&>div]:grid-cols-[minmax(0,1fr)_auto] [&>div]:items-baseline [&>div]:gap-2
              [&>div]:py-3 [&>div]:px-0 [&>div+div]:[border-top:1px_solid_var(--line)] [&_dd]:font-semibold
              [&_small]:block"
            >
              {charges.map((fee, i) => (
                <div key={i}>
                  <dt>{fee.name}</dt>
                  <dd>{formatMoney(Number(fee.amount))}</dd>
                </div>
              ))}
              {!!quote?.roomDepositDifference && (
                <div>
                  <dt>
                    {quote.roomDepositDifference > 0
                      ? '新房押金补差'
                      : '应退房租押金差额'}
                  </dt>
                  <dd>{formatMoney(quote.roomDepositDifference)}</dd>
                </div>
              )}
              {!!quote?.rentAdjustmentAmount && (
                <div>
                  <dt>原房租金调整</dt>
                  <dd>{formatMoney(quote.rentAdjustmentAmount)}</dd>
                </div>
              )}
              {hasKeyRefund && (
                <div>
                  <dt>退还钥匙押金</dt>
                  <dd>退 {formatMoney(Number(values.keyRefundAmount))}</dd>
                </div>
              )}
            </dl>
          </section>
        )}
        <section
          className="flex flex-wrap justify-between items-baseline gap-2 p-4 rounded-ui-card
            [background:var(--brand-tint)] text-brand-ink font-semibold [&_strong]:text-ui-metric
            [&_small]:w-full"
          aria-live="polite"
        >
          <span>
            {quote
              ? quote.netAmount > 0
                ? '租客应补款'
                : quote.netAmount < 0
                  ? '应退给租客'
                  : '本次两清'
              : quoteFailed
                ? '暂无法核对结算净额'
                : '正在核对结算净额'}
          </span>
          {quote && <strong>{formatMoney(Math.abs(quote.netAmount))}</strong>}
          {permissionHint && <small>{permissionHint}</small>}
        </section>
      </div>
      {quote && quote.netAmount < 0 && (
        <Form.Item
          name="refundMethod"
          label="退付方式"
          rules={[{ required: true, message: '请选择退付方式' }]}
        >
          <PickerField
            title="选择退付方式"
            options={Object.entries(paymentMethodLabels).map(
              ([value, label]) => ({ value, label }),
            )}
          />
        </Form.Item>
      )}
    </>
  );
}
