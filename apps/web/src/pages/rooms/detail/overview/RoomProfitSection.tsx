import { Card } from 'antd-mobile';
import { useState } from 'react';
import { useLedgerControllerRoomPeriod } from '@rental-hub/api-client';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import MonthField from '../../../../components/MonthField';
import { currentMonth, formatMoney } from '../../../../lib/format';

/** 按房间和经营月份展示应收、分摊成本与经营毛利。 */
export default function RoomProfitSection({ roomId }: { roomId: string }) {
  const [period, setPeriod] = useState(currentMonth);
  const query = useLedgerControllerRoomPeriod(roomId, { period });
  const ledger = query.data?.data;

  return (
    <Card
      extra={<MonthField value={period} onChange={setPeriod} />}
      className="card-frame"
      headerClassName="section-heading"
      title={<h2>房间经营</h2>}
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!ledger}
        emptyDescription="所选月份暂无房间经营记录"
        onRetry={() => void query.refetch()}
      >
        {ledger && (
          <div className="metric-grid mt-0 pt-0 border-0 tabular-nums">
            {[
              { label: '应收', value: formatMoney(ledger.receivable) },
              { label: '分摊成本', value: formatMoney(ledger.payable) },
              { label: '经营毛利', value: formatMoney(ledger.grossProfit) },
            ].map(({ label, value }) => (
              <div key={label}>
                <span className="metric-label">{label}</span>
                <strong className="metric-value">{value}</strong>
              </div>
            ))}
          </div>
        )}
      </AsyncContent>
    </Card>
  );
}
