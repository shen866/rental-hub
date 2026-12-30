import type { WorkspaceRoomDto } from '@rental-hub/api-client';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { ListEmpty, Notice } from '../../components/business';
import { Choice, Flex, Pager, LoadingState } from '../../components/ui';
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
  const [page, setPage] = useState(1);
  const allowed = can(id, 'bill:view');
  const query = useRead(
    id,
    ['room-reading-months', roomId],
    async (r) => ({ data: await loadReadingMonths(r, roomId) }),
    allowed,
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
  const filtered = filter
    ? query.data.filter((m) => m.month === filter)
    : query.data;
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
        <Choice
          autoWidth
          label="筛选月份"
          value={filter}
          onChange={(month) => {
            setFilter(month);
            setPage(1);
          }}
          options={[
            { value: '', label: '全部月份' },
            ...query.data.map(({ month }) => ({ value: month, label: month })),
            ...(filter && !filtered.length
              ? [{ value: filter, label: filter }]
              : []),
          ]}
        />
      </div>
      <Flex direction="column" gap="card-gap" className="tw:mt-lg">
        {!filtered.length && (
          <ListEmpty
            message={filter ? '所选月份暂无抄表记录' : '暂无抄表记录'}
            reset={
              filter
                ? () => {
                    setFilter('');
                    setPage(1);
                  }
                : undefined
            }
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
