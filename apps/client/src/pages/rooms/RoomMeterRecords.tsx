import { allPages } from '../../lib/allPages';
import {
  leasesControllerList,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { ListEmpty, Notice } from '../../components/business';
import { Choice, Flex, Pager, LoadingState } from '@rental-hub/ui';
import { useRead } from '../../auth/useRead';
import { ReadingMonthCard } from '../meter-readings/ReadingMonthCard';
import { loadReadingMonths } from '../meter-readings/monthlyReadings';

const monthsPerPage = 12;
/** 先计算跨月用量再筛选，更正不改变当前月份或页码。 */
export function RoomMeterRecords({
  room,
  initialMonth = '',
}: {
  room: Pick<
    WorkspaceRoomDto,
    'apartmentId' | 'apartmentName' | 'roomId' | 'roomNo'
  >;
  initialMonth?: string;
}) {
  const { can } = useScope();
  const { roomId, apartmentId: id } = room;
  const [filter, setFilter] = useState(initialMonth);
  const [end, setEnd] = useState('');
  const [leaseId, setLease] = useState('');
  const [page, setPage] = useState(1);
  const allowed = can(id, 'bill:view');
  const query = useRead(
    id,
    ['room-reading-months', roomId],
    async (r) => ({ data: await loadReadingMonths(r, roomId) }),
    allowed,
  );
  const viewLeases = allowed && can(id, 'lease:view');
  const leases = useRead(
    id,
    ['room-reading-leases', roomId],
    async (request) => ({
      data: await allPages((page, pageSize) =>
        leasesControllerList({ roomId, page, pageSize }, request),
      ),
    }),
    viewLeases,
  );
  if (!allowed) return <Notice message="暂无查看抄表记录的权限" />;
  if (query.error)
    return (
      <Notice
        error={query.error}
        busy={query.isFetching}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return <LoadingState>正在读取抄表记录…</LoadingState>;
  const dates = [
    ...new Set(
      [...query.data.map((m) => m.month), filter, end].filter(Boolean),
    ),
  ]
    .sort()
    .reverse();
  const options = dates.map((value) => ({ value, label: value }));
  const filtered = query.data
    .filter((m) => !filter || (m.month >= filter && m.month <= (end || filter)))
    .map((record) =>
      !viewLeases || !leaseId
        ? record
        : {
            ...record,
            cells: record.cells.map((cell) => ({
              ...cell,
              readings: cell.readings.filter((m) => m.leaseId === leaseId),
            })),
          },
    )
    .filter((record) => record.cells.some((cell) => cell.readings.length));
  function reset() {
    setFilter('');
    setEnd('');
    setLease('');
    setPage(1);
  }
  const current = Math.min(
    page,
    Math.ceil(filtered.length / monthsPerPage) || 1,
  );
  const start = (current - 1) * monthsPerPage;
  const months = filtered.slice(start, start + monthsPerPage);
  return (
    <div className="tw:tabular-nums">
      <div className="tw:flex tw:items-center tw:justify-between tw:gap-md">
        <strong className="tw:text-subtitle">
          {room.apartmentName} · {room.roomNo}
        </strong>
      </div>
      <Flex wrap gap="sm" className="tw:mt-md">
        <Choice
          autoWidth
          label="起始月份"
          value={filter}
          onChange={(month) => {
            setFilter(month);
            setEnd('');
            setPage(1);
          }}
          options={[{ value: '', label: '全部月份' }, ...options]}
        />
        {filter && (
          <Choice
            autoWidth
            label="结束月份"
            value={end}
            onChange={(month) => {
              setEnd(month);
              setPage(1);
            }}
            options={[
              { value: '', label: '仅当月' },
              ...options
                .filter((o) => o.value > filter)
                .map((o) => ({ ...o, label: '至 ' + o.label })),
            ]}
          />
        )}
        {viewLeases && leases.data?.length ? (
          <Choice
            autoWidth
            label="筛选租约"
            value={leaseId}
            onChange={(value) => {
              setLease(value);
              setPage(1);
            }}
            options={[
              { value: '', label: '全部租约' },
              ...leases.data.map((l) => ({ value: l.id, label: l.ref })),
            ]}
          />
        ) : null}
      </Flex>
      {viewLeases && leases.error && (
        <Notice error={leases.error} retry={() => void leases.refetch()} />
      )}
      <Flex direction="column" gap="card-gap" className="tw:mt-lg">
        {!filtered.length && (
          <ListEmpty
            message={
              filter || leaseId ? '筛选范围内暂无抄表记录' : '暂无抄表记录'
            }
            reset={filter || leaseId ? reset : undefined}
          />
        )}
        {months.map((record) => (
          <ReadingMonthCard key={record.month} id={id} record={record} />
        ))}
      </Flex>
      <Pager
        page={current}
        total={filtered.length}
        size={monthsPerPage}
        onPageChange={setPage}
      />
    </div>
  );
}
