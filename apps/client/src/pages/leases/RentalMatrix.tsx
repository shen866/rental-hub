import { clsx } from 'clsx';
import {
  floorLabelClasses,
  floorUnitsClasses,
} from '../../components/business/styles';

import { flatButtonClasses, surfaceClasses } from '../../components/ui/styles';

import { floorName } from '../../components/business/Picker/roomSelection';
import { type Candidate } from './viewing';

/** 宽屏工作区并排展示楼层，选择面板保留单列。 */
export function RentalMatrix<T extends Candidate>({
  groups,
  expanded = false,
  cell,
}: {
  expanded?: boolean;
  groups: [string, T[]][];
  cell: (room: T) => React.ReactNode;
}) {
  return (
    <div
      data-matrix-expanded={expanded || undefined}
      className={clsx(
        surfaceClasses,
        'tw:desktop:data-matrix-expanded:p-lg tw:desktop:data-matrix-expanded:grid',
        'tw:desktop:data-matrix-expanded:grid-cols-[repeat(auto-fit,minmax(var(--floor-min),1fr))]',
        'tw:gap-y-md tw:gap-x-xl',
        'tw:pt-2.5 tw:pr-md tw:pb-2.5 tw:pl-1.5',
      )}
    >
      {groups.map(([f, units]) => (
        <div
          className={clsx(
            expanded
              ? 'tw:max-desktop:not-first:mt-sm tw:min-w-0'
              : 'tw:not-first:mt-sm tw:min-w-0',
            flatButtonClasses,
            'tw:grid tw:gap-sm tw:items-start',
            'tw:grid-cols-[--spacing(10)_minmax(0,1fr)]',
          )}
          key={f}
        >
          <small
            className={clsx(
              floorLabelClasses,
              expanded && 'tw:desktop:leading-18',
            )}
          >
            {floorName(f)}
          </small>
          <div
            className={clsx(
              floorUnitsClasses,
              expanded &&
                'tw:desktop:grid-cols-[repeat(auto-fill,minmax(--spacing(19),1fr))] tw:desktop:gap-sm',
            )}
          >
            {units.map(cell)}
          </div>
        </div>
      ))}
    </div>
  );
}
