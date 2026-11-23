import { useState } from 'react';
import { useLedgerControllerRoomPeriod } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityMetrics from '../../components/EntityMetrics';
import MonthField from '../../components/MonthField';
import Section from '../../components/Section';
import { currentMonth, formatMoney } from '../../lib/format';

/** 按房间和经营月份展示应收、分摊成本与经营毛利。 */
export default function RoomProfitSection({ roomId }: { roomId: string }) {
  const [period, setPeriod] = useState(currentMonth);
  const query = useLedgerControllerRoomPeriod(roomId, { period });
  const ledger = query.data?.data;

  return (
    <Section
      title="房间经营"
      extra={<MonthField value={period} onChange={setPeriod} />}
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!ledger}
        onRetry={() => void query.refetch()}
      >
        {ledger && (
          <EntityMetrics
            items={[
              { label: '应收', value: formatMoney(ledger.receivable) },
              { label: '分摊成本', value: formatMoney(ledger.payable) },
              { label: '经营毛利', value: formatMoney(ledger.grossProfit) },
            ]}
          />
        )}
      </AsyncContent>
    </Section>
  );
}
