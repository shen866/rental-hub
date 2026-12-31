import { visitsEnabled } from '../../features';
import { Button, StickyToolbar } from '../../components/ui';
import { RecruitRooms } from './RecruitRooms';
import type { RecruitUnit } from './recruitmentRules';

/** 新预订和直签从空房中选房，矩阵同时提供已有预订的入口。 */
export function RecruitView({
  pool,
  bookedOnly,
  sign,
  pick,
  visit,
  toggleVisits,
}: {
  pool: RecruitUnit[];
  bookedOnly: boolean;
  sign?: () => void;
  pick: (unit: RecruitUnit) => void;
  visit: boolean;
  toggleVisits: () => void;
}) {
  return (
    <>
      {visit && sign && (
        <StickyToolbar
          padded={false}
          layer={5}
          className="tw:flex tw:items-center tw:gap-sm tw:-mt-1.5 tw:py-1.5 tw:h-viewbar"
        >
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
          pick={pick}
        />
      )}
    </>
  );
}
