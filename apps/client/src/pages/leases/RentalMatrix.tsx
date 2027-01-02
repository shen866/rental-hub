import { clsx } from 'clsx';
import {
  floorLabelClasses,
  floorUnitsClasses,
} from '../../components/business/styles';

import { flatButtonClasses, surfaceClasses } from '@rental-hub/ui/styles';

import { floorName } from '../../components/business/Picker/roomSelection';
import { type Candidate } from './viewing';

/** 选房面板按楼层单列排列。 */
export function RentalMatrix<T extends Candidate>({
  groups,
  cell,
}: {
  groups: [string, T[]][];
  cell: (room: T) => React.ReactNode;
}) {
  return (
    <div
      className={clsx(surfaceClasses, 'tw:pt-2.5 tw:pr-md tw:pb-2.5 tw:pl-1.5')}
    >
      {groups.map(([f, units]) => (
        <div
          className={clsx(
            'tw:not-first:mt-sm tw:min-w-0',
            flatButtonClasses,
            'tw:grid tw:gap-sm tw:items-start',
            'tw:grid-cols-[--spacing(10)_minmax(0,1fr)]',
          )}
          key={f}
        >
          <small className={floorLabelClasses}>{floorName(f)}</small>
          <div className={floorUnitsClasses}>{units.map(cell)}</div>
        </div>
      ))}
    </div>
  );
}
