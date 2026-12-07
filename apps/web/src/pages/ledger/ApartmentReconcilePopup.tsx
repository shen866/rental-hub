import { Card } from 'antd-mobile';
import RecordDetailOverlay from '../../components/RecordDetailOverlay';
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
    <RecordDetailOverlay
      label="公寓经营月份对账"
      visible={Boolean(apartmentId)}
      onClose={onClose}
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!detail}
        onRetry={() => void query.refetch()}
      >
        {detail && (
          <div className="grid min-w-0 gap-3">
            <Card
              className="card-frame"
              title={<h2>{apartmentName}</h2>}
              extra={detail.period}
            >
              <DescriptionList
                items={[
                  {
                    label: '账期已收 / 应收',
                    valueClassName: 'text-income',
                    value:
                      formatMoney(detail.billProgress?.received) +
                      ' / ' +
                      formatMoney(detail.billProgress?.receivable),
                  },
                  {
                    label: '账期已付 / 应付',
                    valueClassName: 'text-expense',
                    value:
                      formatMoney(detail.billProgress?.paid) +
                      ' / ' +
                      formatMoney(detail.billProgress?.payable),
                  },
                  {
                    label: '本账期剩余待收',
                    valueClassName: 'text-income',
                    value: formatMoney(detail.remaining),
                  },
                ]}
              />
            </Card>
            <Card className="card-frame" title={<h2>经营收支</h2>}>
              <DescriptionList
                items={[
                  {
                    label: '经营应收',
                    valueClassName: 'text-income',
                    value: formatMoney(detail.receivable),
                  },
                  {
                    label: '预期应收（未出账计划）',
                    valueClassName: 'text-income',
                    value: formatMoney(detail.expectedReceivable),
                  },
                  {
                    label: '经营应付',
                    valueClassName: 'text-expense',
                    value: formatMoney(detail.payable),
                  },
                  {
                    label: '当月实收',
                    valueClassName: 'text-income',
                    value: formatMoney(detail.received),
                  },
                  {
                    label: '当月实付',
                    valueClassName: 'text-expense',
                    value: formatMoney(detail.paid),
                  },
                  {
                    label: '核销损失',
                    value: formatMoney(detail.writeOffLoss),
                  },
                  { label: '经营毛利', value: formatMoney(detail.grossProfit) },
                  { label: '水电差价', value: formatMoney(detail.utilityDiff) },
                  {
                    label: '附加费收入',
                    valueClassName: 'text-income',
                    value: formatMoney(detail.feeIncome),
                  },
                ]}
              />
            </Card>
            <Card className="card-frame" title={<h2>房源经营</h2>}>
              <DescriptionList
                items={[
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
                    label: '有效租约',
                    value: `${detail.effectiveLeaseCount} 份`,
                  },
                ]}
              />
            </Card>
            <Card className="card-frame" title={<h2>押金</h2>}>
              <DescriptionList
                items={[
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
                ]}
              />
            </Card>
          </div>
        )}
      </AsyncContent>
    </RecordDetailOverlay>
  );
}
