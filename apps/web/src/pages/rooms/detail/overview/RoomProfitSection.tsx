import { Card } from 'antd-mobile';
import { useState } from 'react';
import { useLedgerControllerRoomPeriod } from '@rental-hub/api-client';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import MonthField from '../../../../components/MonthField/MonthField';
import { currentMonth, formatMoney } from '../../../../lib/format';

/** 按房间和经营月份展示应收、分摊成本与经营毛利。 */
export default function RoomProfitSection({ roomId }: { roomId: string }) {
  const [period, setPeriod] = useState(currentMonth);
  const query = useLedgerControllerRoomPeriod(roomId, { period });
  const ledger = query.data?.data;

  return (
    <Card
      extra={<MonthField value={period} onChange={setPeriod} />}
      className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
      headerClassName="section-heading"
      title={<h2>房间经营</h2>}
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!ledger}
        onRetry={() => void query.refetch()}
      >
        {ledger && (
          <div
            className="grid grid-cols-3 gap-y-3 gap-x-2 pt-4 mt-4 [border-top:1px_solid_var(--line)]
            [@media(max-width:360px)]:grid-cols-2
            [@media(max-width:360px)]:[&>:last-child:nth-child(odd)]:col-span-full"
          >
            {[
              { label: '应收', value: formatMoney(ledger.receivable) },
              { label: '分摊成本', value: formatMoney(ledger.payable) },
              { label: '经营毛利', value: formatMoney(ledger.grossProfit) },
            ].map(({ label, value }) => (
              <div className="min-w-0" key={label}>
                <span
                  className="block [color:var(--metric-label-color,var(--muted))] text-ui-meta leading-ui-body mb-1
                  me-[var(--metric-label-margin-inline-end,0)]"
                >
                  {label}
                </span>
                <strong className="block [color:var(--metric-value-color,inherit)] font-semibold text-ui-body leading-ui-body [overflow-wrap:break-word]">
                  {value}
                </strong>
              </div>
            ))}
          </div>
        )}
      </AsyncContent>
    </Card>
  );
}
