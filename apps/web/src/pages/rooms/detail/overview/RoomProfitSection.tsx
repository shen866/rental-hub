import { Card } from 'antd-mobile';
import { useState } from 'react';
import { useLedgerControllerRoomPeriod } from '@rental-hub/api-client';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import MonthField from '../../../../components/MonthField/MonthField';
import { currentMonth, formatMoney } from '../../../../lib/format';
import cardStyles from '../../../../styles/card.module.css';
import metricStyles from '../../../../styles/metric.module.css';

/** 按房间和经营月份展示应收、分摊成本与经营毛利。 */
export default function RoomProfitSection({ roomId }: { roomId: string }) {
  const [period, setPeriod] = useState(currentMonth);
  const query = useLedgerControllerRoomPeriod(roomId, { period });
  const ledger = query.data?.data;

  return (
    <Card
      extra={<MonthField value={period} onChange={setPeriod} />}
      className={cardStyles.card}
      headerClassName={cardStyles.sectionHeading}
      title={<h2>房间经营</h2>}
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!ledger}
        onRetry={() => void query.refetch()}
      >
        {ledger && (
          <div className={metricStyles.entityMetrics}>
            {[
              { label: '应收', value: formatMoney(ledger.receivable) },
              { label: '分摊成本', value: formatMoney(ledger.payable) },
              { label: '经营毛利', value: formatMoney(ledger.grossProfit) },
            ].map(({ label, value }) => (
              <div className={metricStyles.metric} key={label}>
                <span className={metricStyles.metricLabel}>{label}</span>
                <strong className={metricStyles.metricValue}>{value}</strong>
              </div>
            ))}
          </div>
        )}
      </AsyncContent>
    </Card>
  );
}
