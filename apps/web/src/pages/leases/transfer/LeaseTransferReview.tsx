import { RightOutline } from 'antd-mobile-icons';
import type { TransferSettlementQuoteDto } from '@rental-hub/api-client';
import Selector from '../../../components/Selector';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import Form from '../../../components/Form';
import { formatMoney } from '../../../lib/format';
import { paymentMethodLabels } from '../../../lib/labels';
import type { TransferFormValues } from './LeaseTransferForm';
import LeaseTransferUtilities from './LeaseTransferUtilities';
import styles from './LeaseTransfer.module.css';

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
          <DescriptionList
            layout="rows"
            className={styles.facts}
            items={[
              { label: '换房交接日', value: newStartDate },
              {
                label: '旧房计租至',
                value: `${oldEndDate} · 按实际入住天数折算`,
              },
              {
                label: '新房租期',
                value: (
                  <>
                    {newStartDate} 至{' '}
                    {values.openEnded ? '不定期' : values.endDate}
                  </>
                ),
              },
              {
                label: '新房首期',
                value: values.collectFirst
                  ? quote
                    ? formatMoney(quote.firstAmount)
                    : '正在核算'
                  : '另行收取',
              },
              {
                label: '新房每期租金',
                value: formatMoney(Number(values.rentAmount)),
              },
              {
                label: '新房约定押金',
                value: formatMoney(Number(values.roomDepositAmount)),
              },
            ]}
          />
          <details className={styles.handover}>
            <summary>交接明细</summary>
            <DescriptionList
              layout="rows"
              className={styles.facts}
              items={[
                {
                  label: '自动续租',
                  value: values.autoRenew ? '开启' : '关闭',
                },
                {
                  label: '付款周期',
                  value: '月付',
                },
                { label: '交租日', value: <>每月 {values.paymentDay} 日</> },
                {
                  label: '新房水电单价',
                  value: (
                    <>
                      {values.waterUnitPrice} 元/吨 · {values.powerUnitPrice}{' '}
                      元/度
                    </>
                  ),
                },
                {
                  label: '新房水表起始',
                  value: `${values.initialWaterReading ?? '—'} 吨`,
                },
                {
                  label: '新房电表起始',
                  value: `${values.initialPowerReading ?? '—'} 度`,
                },
                ...(values.fees ?? []).map((fee, index) => ({
                  id: index,
                  label: fee.name,
                  value: `${formatMoney(Number(fee.amount))} / 期`,
                })),
                ...(values.returnedKeyCount
                  ? [
                      {
                        label: '退还钥匙',
                        value: `${values.returnedKeyCount} 把`,
                      },
                    ]
                  : []),
                ...(values.inspectionNote
                  ? [{ label: '原房验收说明', value: values.inspectionNote }]
                  : []),
              ]}
            />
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
            <dl className={styles.amounts}>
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
          <Selector
            className="field-selector"
            aria-label="退付方式"
            options={Object.entries(paymentMethodLabels).map(
              ([value, label]) => ({ value, label }),
            )}
          />
        </Form.Item>
      )}
    </>
  );
}
