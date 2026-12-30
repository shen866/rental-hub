import { visitsEnabled } from '../../features';
import { useState } from 'react';
import { Button, StickyToolbar } from '../../components/ui';
import { RecruitRooms, type RoomSelection } from './RecruitRooms';
import type { RecruitUnit } from './recruitmentRules';

/** 新预订和直签从空房中选房，矩阵同时提供已有预订的入口。 */
export function RecruitView({
  pool,
  bookedOnly,
  reserve,
  sign,
  pick,
  visit,
  toggleVisits,
}: {
  pool: RecruitUnit[];
  bookedOnly: boolean;
  reserve?: () => void;
  sign?: () => void;
  pick: (unit: RecruitUnit) => void;
  visit: boolean;
  toggleVisits: () => void;
}) {
  const [last, setLast] = useState<RoomSelection>();
  return (
    <>
      {sign && (
        <StickyToolbar
          padded={false}
          layer={5}
          className="tw:flex tw:items-center tw:gap-sm tw:-mt-1.5 tw:py-1.5 tw:h-viewbar"
        >
          {reserve && (
            <Button
              appearance="soft"
              icon="Book"
              className="tw:flex-1 tw:min-h-11.5"
              onClick={reserve}
            >
              新增预订
            </Button>
          )}
          <Button
            icon="Sign"
            className="tw:flex-1 tw:min-h-11.5"
            onClick={sign}
          >
            直接签约
          </Button>
        </StickyToolbar>
      )}
      {visitsEnabled && (
        <Button appearance="link" onClick={toggleVisits}>
          {visit ? '返回房源' : '预约带看'}
        </Button>
      )}
      {!visit && (
        <RecruitRooms
          mode="browse"
          items={pool}
          bookedOnly={bookedOnly}
          previous={last}
          pick={(unit, value) => {
            setLast(value);
            pick(unit);
          }}
        />
      )}
    </>
  );
}
