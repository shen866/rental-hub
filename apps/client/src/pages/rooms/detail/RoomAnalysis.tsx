import { ledgerControllerRoomPeriod } from '@rental-hub/api-client';
import { useState } from 'react';
import { useScope } from '../../../auth/useScope';
import { Notice } from '../../../components/business';
import { TextInput, Info, ListRow } from '../../../components/ui';
import { money } from '../../../lib/money';
import { useRead } from '../../../auth/useRead';
import type { WorkspaceRoomDto } from '@rental-hub/api-client';

/** 按所选月份读取单间经营数据。 */
export function RoomAnalysis({
  room,
  today,
  openRecords,
}: {
  room: Pick<
    WorkspaceRoomDto,
    'roomId' | 'apartmentId' | 'apartmentName' | 'roomNo'
  >;
  today: string;
  openRecords: () => void;
}) {
  const { can } = useScope();
  const { roomId, apartmentId: id } = room;
  const [period, choose] = useState(today.slice(0, 7));
  const ledger = useRead(id, ['room-period', roomId, period], (r) =>
    ledgerControllerRoomPeriod(roomId, { period }, r),
  );
  if (ledger.error)
    return (
      <Notice
        error={ledger.error}
        busy={ledger.isFetching}
        retry={() => void ledger.refetch()}
      />
    );
  return (
    <>
      <TextInput
        aria-label="月份"
        type="month"
        value={period}
        onChange={(e) => {
          if (e.target.value) choose(e.target.value);
        }}
      />
      {ledger.data && (
        <div>
          <section className="tw:bg-fin tw:text-inverse tw:rounded-card tw:p-card-pad">
            {room.apartmentName} · {room.roomNo} · 按登记收款估算毛利
            <strong className="tw:block tw:text-balance">
              {money(
                (Math.round(ledger.data.received * 100) -
                  Math.round(ledger.data.payable * 100)) /
                  100,
              )}
            </strong>
            经营净收 {money(ledger.data.received)} − 分摊成本{' '}
            {money(ledger.data.payable)}
          </section>
          <Info label="本月到期待收">{money(ledger.data.remaining)}</Info>
          <p>
            估算按当月登记收款扣除退款、冲正和按房间比例分摊的应付成本，不含押金。经营毛利按账期应收减核销损失和应付计算。
          </p>
          <Info label="应收">{money(ledger.data.receivable)}</Info>
          <Info label="应付">{money(ledger.data.payable)}</Info>
          <Info label="经营毛利">{money(ledger.data.grossProfit)}</Info>
          {can(id, 'lease:view') && (
            <ListRow title="查看房间记录" onClick={openRecords} />
          )}
          <Info label="空置天数">{ledger.data.vacancyDays ?? '未知'}</Info>
          <Info label="空置成本">
            {ledger.data.vacancyCost == null
              ? '未知'
              : money(ledger.data.vacancyCost)}
          </Info>
        </div>
      )}
    </>
  );
}
