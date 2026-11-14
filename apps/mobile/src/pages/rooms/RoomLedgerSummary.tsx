import { useLedgerControllerRoomPeriod } from '@rental-hub/api-client';
import { useState } from 'react';
import AsyncContent from '../../components/AsyncContent';
import MonthField from '../../components/MonthField';
import Section from '../../components/Section';
import { currentMonth, formatMoney, formatPercent } from '../../lib/format';

export default function RoomLedgerSummary({ roomId }: { roomId: string }) {
  const [period, setPeriod] = useState(currentMonth);
  const query = useLedgerControllerRoomPeriod(roomId, { period });
  const result = query.data?.data;

  return (
    <Section
      title="房间经营台账"
      extra={<MonthField value={period} onChange={setPeriod} />}
    >
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!result}
        onRetry={() => void query.refetch()}
      >
        {result && (
          <div className="record-list">
            <div className="record-row">
              <span>实际应收</span>
              <strong>{formatMoney(result.receivable)}</strong>
            </div>
            <div className="record-row">
              <span>预计应收</span>
              <strong>{formatMoney(result.expectedReceivable)}</strong>
            </div>
            <div className="record-row">
              <span>应付成本</span>
              <strong>{formatMoney(result.payable)}</strong>
            </div>
            <div className="record-row">
              <span>预计应付</span>
              <strong>{formatMoney(result.expectedPayable)}</strong>
            </div>
            <div className="record-row">
              <span>毛利</span>
              <strong>{formatMoney(result.grossProfit)}</strong>
            </div>
            <div className="record-row">
              <span>水电差价</span>
              <strong>{formatMoney(result.utilityDiff)}</strong>
            </div>
            <div className="record-row">
              <span>管理费</span>
              <strong>{formatMoney(result.managementFee)}</strong>
            </div>
            <div className="record-row">
              <span>空置天数</span>
              <strong>{result.vacancyDays} 天</strong>
            </div>
            <div className="record-row">
              <span>空置成本</span>
              <strong>
                {result.vacancyCost == null
                  ? '—'
                  : formatMoney(result.vacancyCost)}
              </strong>
            </div>
            <div className="record-row">
              <span>出租率</span>
              <strong>
                {result.occupancy == null
                  ? '—'
                  : formatPercent(result.occupancy)}
              </strong>
            </div>
            <div className="record-row">
              <span>租金覆盖率</span>
              <strong>
                {result.rentCoverage == null
                  ? '—'
                  : formatPercent(result.rentCoverage)}
              </strong>
            </div>
            <div className="record-row">
              <span>租客押金净额</span>
              <strong>{formatMoney(result.tenantDepositNet)}</strong>
            </div>
            <div className="record-row">
              <span>房东押金净额</span>
              <strong>{formatMoney(result.landlordDepositNet)}</strong>
            </div>
            <div className="record-row">
              <span>押金净头寸</span>
              <strong>{formatMoney(result.depositNetPosition)}</strong>
            </div>
          </div>
        )}
      </AsyncContent>
    </Section>
  );
}
