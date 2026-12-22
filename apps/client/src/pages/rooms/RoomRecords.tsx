import {
  leasesControllerList,
  ledgerControllerRoomPeriod,
  meterReadingsControllerList,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { Link } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { useState } from 'react';
import { Notice } from '../../components/business';
import { TextInput, Info, ListRow, Pager } from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../lib/operations';

/** 读数、合同和经营数据按房间查询，历史合同可继续进入详情。 */
export default function RoomRecords({
  room,
  today,
  tab,
  open,
  records,
}: {
  room: WorkspaceRoomDto;
  today: string;
  tab: string;
  records: () => void;
  open: (id: string) => void;
}) {
  const { can } = useScope();
  const { roomId, apartmentId: id } = room;
  const [page, set] = useState(1);
  const [period, choose] = useState(today.slice(0, 7));
  const leases = useRead(
    id,
    ['room-history', roomId, page],
    (r) => leasesControllerList({ roomId, page, pageSize: 20 }, r),
    tab === '租住与办理记录',
  );
  const meters = useRead(
    id,
    ['room-readings', roomId, page],
    (r) =>
      meterReadingsControllerList(
        { roomId, page, pageSize: 20, meterScope: 'ROOM' },
        r,
      ),
    tab === '水电读数',
  );
  const ledger = useRead(
    id,
    ['room-period', roomId, period],
    (r) => ledgerControllerRoomPeriod(roomId, { period }, r),
    tab === '房间经营分析',
  );
  const failed = [leases, meters, ledger].find((q) => q.error);
  if (failed)
    return (
      <Notice
        error={failed.error}
        busy={failed.isFetching}
        retry={() => void failed.refetch()}
      />
    );
  if (tab === '房间经营分析')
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
              <ListRow title="查看房间记录" onClick={records} />
            )}
            <Info label="空置天数">{ledger.data.vacancyDays ?? '—'}</Info>
          </div>
        )}
      </>
    );
  if (tab === '水电读数')
    return (
      meters.data && (
        <div>
          <Link to={'/meters?view=history&apt=' + id + '&room=' + roomId}>
            历史与纠正 · {room.roomNo} ›
          </Link>
          {meters.data.items.map((m) => (
            <Info
              key={m.id}
              label={
                m.month + ' · ' + (m.meterType === 'WATER' ? '水表' : '电表')
              }
            >
              {m.value}
            </Info>
          ))}
          <Pager page={page} total={meters.data.total} onPageChange={set} />
        </div>
      )
    );
  return (
    leases.data && (
      <div>
        {leases.data.items.map((l) => (
          <ListRow
            key={l.id}
            title={l.tenant.name}
            description={
              l.startDate.slice(0, 10) +
              ' 至 ' +
              (l.endDate?.slice(0, 10) ?? '不定期')
            }
            tail={l.occupiesRoom ? '在租' : '已结束'}
            onClick={() => open(l.id)}
          />
        ))}
        <Pager page={page} total={leases.data.total} onPageChange={set} />
      </div>
    )
  );
}
