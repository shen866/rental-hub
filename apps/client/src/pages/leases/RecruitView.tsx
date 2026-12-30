import { clsx } from 'clsx';
import { useState, type ReactNode } from 'react';
import { Button, Segments, StickyToolbar } from '../../components/ui';
import { RecruitRooms, type RoomSelection } from './RecruitRooms';
import type { RecruitUnit } from './recruitmentRules';
export type RecruitTab = 'available' | 'visits' | 'bookings';
const tabs: { value: RecruitTab; label: string }[] = [
  { value: 'available', label: '可带看' },
  { value: 'visits', label: '预约带看' },
  { value: 'bookings', label: '预订' },
];
/** 统一可带看房间矩阵、状态统计和多条件筛选。 */
export function RecruitView({
  pool,
  tab,
  select,
  sign,
  pick,
  schedule,
}: {
  pool: RecruitUnit[];
  tab: RecruitTab;
  select: (tab: RecruitTab) => void;
  sign?: () => void;
  pick: (unit: RecruitUnit) => void;
  schedule: ReactNode;
}) {
  const [last, setLast] = useState<RoomSelection>();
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
      <div hidden={tab !== 'available'}>
        <RecruitRooms
          mode="browse"
          items={pool}
          previous={last}
          pick={(unit, value) => {
            setLast(value);
            pick(unit);
          }}
        />
      </div>
      {tab !== 'available' && schedule}
    </>
  );
}
