import { clsx } from 'clsx';
import { useState, type ReactNode } from 'react';
import { RoomStatusTag } from '../../components/business';
import {
  Button,
  Segments,
  Tag,
  StickyGroup,
  StickyToolbar,
} from '../../components/ui';
import { FilterTrigger } from './FilterTrigger';
import { RentalMatrix } from './RentalMatrix';
import { ViewingFilter } from './ViewingFilter';
import { initial, matchesViewing, type Candidate } from './viewing';
import { RentalCell } from './RentalCell';

export type RecruitTab = 'available' | 'visits' | 'bookings';
const tabs: { value: RecruitTab; label: string }[] = [
  { value: 'available', label: '可带看' },
  { value: 'visits', label: '预约带看' },
  { value: 'bookings', label: '预订' },
];
/** 统一可带看房间矩阵、状态统计和多条件筛选。 */
export function RecruitView({
  pool,
  today,
  tab,
  select,
  sign,
  pick,
  schedule,
}: {
  pool: (Candidate & { vacant: boolean; price: string })[];
  today: string;
  tab: RecruitTab;
  select: (tab: RecruitTab) => void;
  sign?: () => void;
  pick: (id: string) => void;
  schedule: ReactNode;
}) {
  const [filtering, edit] = useState(false);
  const [filter, setFilter] = useState(initial);
  const units = pool.filter((r) => matchesViewing(r, filter, today));
  const count = [
    filter.status !== '全部',
    filter.floor.length,
    filter.layout.length,
    filter.direction.length,
    filter.rent.some(Boolean),
    filter.area.some(Boolean),
  ].filter(Boolean).length;
  const free = units.filter((r) => r.vacant).length;
  return (
    <>
      <StickyToolbar
        padded={false}
        layer={5}
        className={clsx(
          'tw:gap-2.5 tw:flex tw:items-center tw:justify-between',
          'tw:-mt-1.5 tw:py-1.5 tw:h-viewbar',
          'tw:[&_button]:whitespace-nowrap',
        )}
      >
        <Segments
          className="tw:flex-1 tw:max-w-90 tw:m-0"
          label="招租"
          items={tabs}
          value={tab}
          onChange={select}
        />
        {sign && (
          <Button
            icon="Sign"
            className="tw:flex-none tw:min-h-11.5 tw:max-phone-wide:px-2.5 tw:max-phone-wide:text-label"
            onClick={sign}
          >
            直接签约
          </Button>
        )}
      </StickyToolbar>
      {tab !== 'available' ? (
        schedule
      ) : (
        <>
          <div className="tw:gap-md tw:min-h-hit tw:flex tw:items-center tw:justify-between">
            <div className="tw:flex tw:gap-md tw:text-caption tw:flex-wrap tw:max-compact:gap-1.5 tw:max-compact:text-micro">
              <RoomStatusTag tone="vacant">
                可出租 <b>{free}</b> 间
              </RoomStatusTag>
              <Tag tone="purple">
                即将退租 <b>{units.length - free}</b> 间
              </Tag>
            </div>
            <FilterTrigger count={count} open={() => edit(true)} />
          </div>
          {Array.from(
            Map.groupBy(units, (r) => r.apartmentId),
            ([id, rows]) => (
              <StickyGroup
                headingClassName="tw:[--group-top:var(--viewbar-height)]"
                key={id}
                title={rows[0].apartment}
                count={rows.length + ' 间'}
              >
                <div className="tw:mb-card-gap tw:min-w-0">
                  <RentalMatrix
                    expanded
                    groups={Array.from(Map.groupBy(rows, (r) => r.floor))}
                    cell={(r) => (
                      <RentalCell key={r.id} r={r} open={() => pick(r.id)} />
                    )}
                  />
                </div>
              </StickyGroup>
            ),
          )}
          {filtering && (
            <ViewingFilter
              today={today}
              criteria={filter}
              items={pool}
              apply={setFilter}
              close={() => edit(false)}
            />
          )}
        </>
      )}
    </>
  );
}
