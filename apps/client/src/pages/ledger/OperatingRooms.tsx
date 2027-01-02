import { Evidence } from './Evidence';
import { useState } from 'react';
import { ledgerControllerOperatingRooms } from '@rental-hub/api-client';
import {
  Button,
  Card,
  Choice,
  Drawer,
  Empty,
  LoadingState,
  TextInput,
} from '@rental-hub/ui';
import { useRead } from '../../auth/useRead';
import { Notice } from '../../components/business';
import { money } from '../../lib/money';
import { today } from '../../lib/today';

const statuses: Record<string, string> = {
  VACANT: '空置',
  OCCUPIED: '在租',
  PENDING_START: '待起租',
  PENDING_MOVE_IN: '待入住',
  PENDING_MOVE_OUT: '待退房',
  EXITED: '已退出',
};
export function OperatingRooms({
  id,
  name,
  close,
}: {
  id: string;
  name: string;
  close: () => void;
}) {
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [detail, open] = useState<{ item: string; kind: string }>();
  const [selected, select] = useState('');
  const query = useRead(id, ['operating-rooms'], (r) =>
    ledgerControllerOperatingRooms(r),
  );
  const rows = query.data ?? [];
  const results = rows.filter(
    (r) =>
      r.roomNo.includes(search.trim()) &&
      (!filter ||
        (filter === '维修中'
          ? r.maintenance
          : filter === '待收'
            ? r.due > 0
            : r.status === filter)),
  );
  const room = rows.find((r) => r.roomNo === selected);
  const total = rows.filter((r) => r.status !== 'EXITED').length;
  const occupied = rows.filter(
    (r) => r.status === 'OCCUPIED' || r.status === 'PENDING_MOVE_OUT',
  ).length;
  const vacant = rows.filter((r) => r.status === 'VACANT').length;
  return (
    <Drawer
      title={name + ' · 房间经营'}
      onClose={close}
      onBack={
        detail ? () => open(undefined) : selected ? () => select('') : undefined
      }
    >
      {query.error ? (
        <Notice error={query.error} retry={() => void query.refetch()} />
      ) : query.isFetching ? (
        <LoadingState>正在读取房间…</LoadingState>
      ) : detail ? (
        <Evidence id={id} item={detail.item} kind={detail.kind} />
      ) : room ? (
        <>
          <Card stack>
            <h3>
              {room.roomNo} 房 · {statuses[room.status]}{' '}
              {room.maintenance ? '· 维修中' : ''}
            </h3>
            <p>
              截至 {today()} · 当前待收 {money(room.due)}
            </p>
            {room.monthly != null && (
              <>
                <strong>月租 {money(room.monthly)}</strong>
                <p>
                  {room.start} 至 {room.end ?? '不定期'}
                </p>
              </>
            )}
            {room.status === 'VACANT' && (
              <p>
                {room.vacantSince
                  ? '自 ' +
                    room.vacantSince +
                    ' 空置 ' +
                    Math.floor(
                      (Date.parse(today()) - Date.parse(room.vacantSince)) /
                        86400000,
                    ) +
                    ' 天'
                  : '空置起日未知'}
              </p>
            )}
          </Card>
          {room.bills?.map((item, i) => (
            <Button
              key={item}
              appearance="link"
              onClick={() => open({ kind: 'bill', item })}
            >
              待收明细 {i + 1}
            </Button>
          ))}
          {room.repairs?.map((item, i) => (
            <Button
              key={item}
              appearance="link"
              onClick={() => open({ kind: 'expense', item })}
            >
              维修支出 {i + 1}
            </Button>
          ))}
        </>
      ) : (
        <>
          <p>
            在租 {occupied} / {total} 间{' '}
            {total > 0 &&
              '· 出租率 ' + ((100 * occupied) / total).toFixed(1) + '%'}{' '}
            · 空置 {vacant} 间 · 维修中{' '}
            {rows.filter((r) => r.maintenance).length} 间
          </p>
          <TextInput
            label="搜索房号"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Choice
            label="筛选房间"
            value={filter}
            onChange={setFilter}
            options={[
              { value: '', label: '全部房间' },
              ...Object.entries(statuses).map(([value, label]) => ({
                value,
                label,
              })),
              { value: '维修中', label: '维修中' },
              { value: '待收', label: '待收' },
            ]}
          />
          {results.length ? (
            results.map((r) => (
              <Button
                key={r.roomNo}
                appearance="link"
                onClick={() => select(r.roomNo)}
              >
                {r.floor != null ? r.floor + '楼 · ' : ''}
                {r.roomNo} · {statuses[r.status]}
                {r.maintenance ? ' · 维修中' : ''}
                {r.due > 0 ? ' · 待收 ' + money(r.due) : ''}
              </Button>
            ))
          ) : (
            <Empty>{rows.length ? '没有匹配的房间' : '暂无房间'}</Empty>
          )}
        </>
      )}
    </Drawer>
  );
}
