import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import { useLedgerControllerApartmentPeriod } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import DescriptionList from '../../components/DescriptionList/DescriptionList';
import { formatMoney, formatPercent } from '../../lib/format';

/** 随所选公寓和月份更新对账明细。 */
export default function ApartmentReconcilePopup({
  apartmentId,
  apartmentName,
  period,
  onClose,
}: {
  apartmentId: string | null;
  apartmentName: string;
  period: string;
  onClose: () => void;
}) {
  const query = useLedgerControllerApartmentPeriod(
    apartmentId ?? '',
    { period },
    { query: { enabled: Boolean(apartmentId) } },
  );
  const detail = query.data?.data;

  return (
    <ResponsivePopup
      detail
      label="公寓经营月份对账"
      visible={Boolean(apartmentId)}
      onClose={onClose}
    >
      <div
        className="[--form-popup-gutter:var(--space-16)] max-h-[inherit]
        [padding:0_var(--form-popup-gutter)_calc(var(--space-24)_+_env(safe-area-inset-bottom,0px))]
        overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]
        [.scope-popup-bottom-sheet-body-list_&]:h-full"
      >
        <h2
          className="sticky top-0 z-2 [padding:var(--space-20)_40px_var(--space-12)_0] bg-surface text-ui-title
          font-semibold leading-ui-heading"
        >
          公寓经营月份对账
        </h2>
        <p className="text-muted text-ui-secondary leading-ui-body [margin:-4px_0_var(--space-16)]">
          {apartmentName} · {period}
        </p>
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!detail}
          onRetry={() => void query.refetch()}
        >
          {detail && (
            <DescriptionList
              items={[
                { label: '经营月份', value: detail.period },
                {
                  label: '账期已收 / 应收',
                  value:
                    formatMoney(detail.billProgress?.received) +
                    ' / ' +
                    formatMoney(detail.billProgress?.receivable),
                },
                {
                  label: '账期已付 / 应付',
                  value:
                    formatMoney(detail.billProgress?.paid) +
                    ' / ' +
                    formatMoney(detail.billProgress?.payable),
                },
                { label: '经营应收', value: formatMoney(detail.receivable) },
                {
                  label: '预期应收（未出账计划）',
                  value: formatMoney(detail.expectedReceivable),
                },
                { label: '经营应付', value: formatMoney(detail.payable) },
                { label: '当月实收', value: formatMoney(detail.received) },
                { label: '当月实付', value: formatMoney(detail.paid) },
                {
                  label: '本账期剩余待收',
                  value: formatMoney(detail.remaining),
                },
                { label: '核销损失', value: formatMoney(detail.writeOffLoss) },
                { label: '经营毛利', value: formatMoney(detail.grossProfit) },
                { label: '水电差价', value: formatMoney(detail.utilityDiff) },
                {
                  label: '附加费收入',
                  value: formatMoney(detail.feeIncome),
                },
                {
                  label: '空置成本',
                  value:
                    detail.vacancyCost == null
                      ? '不可用'
                      : formatMoney(detail.vacancyCost),
                },
                {
                  label: '空置天数',
                  value:
                    detail.vacancyDays == null
                      ? '不可用'
                      : `${detail.vacancyDays} 天`,
                },
                { label: '出租率', value: formatPercent(detail.occupancy) },
                {
                  label: '租金覆盖度',
                  value: formatPercent(detail.rentCoverage),
                },
                {
                  label: '租客押金净额',
                  value: formatMoney(detail.tenantDepositNet),
                },
                {
                  label: '房东押金净额',
                  value: formatMoney(detail.landlordDepositNet),
                },
                {
                  label: '押金净头寸',
                  value: formatMoney(detail.depositNetPosition),
                },
                {
                  label: '有效租约',
                  value: `${detail.effectiveLeaseCount} 份`,
                },
              ]}
            />
          )}
        </AsyncContent>
      </div>
    </ResponsivePopup>
  );
}
