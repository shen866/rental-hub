import { clsx } from 'clsx';
import { flatButtonClasses } from '../../ui/controlStyles';

export type Tone = keyof typeof roomStatusLabels;
export type Unit = {
  id: string;
  no: string;
  floor: number | null;
  tone: Tone;
  markers?: string;
};
export const floorLabel = (n: number | null) => (n === null ? '其他' : n + 'F');
export const roomChoicesClasses =
  'tw:flex tw:flex-wrap tw:gap-1.5 tw:max-h-55 tw:overflow-auto';
export const walkFloorStyle = clsx(
  flatButtonClasses,
  'tw:grid tw:grid-cols-[--spacing(7.25)_1fr] tw:gap-sm tw:items-start',
);
export const roomStatusLabels = {
  occupied: '在租',
  vacant: '空置',
  repair: '维修中',
  inactive: '未运营',
  unknown: '未知',
};

export const floorLabelClasses =
  'tw:text-center tw:text-micro tw:font-semibold tw:leading-13 tw:divider-r';

export const floorUnitsClasses =
  'tw:grid tw:grid-cols-[repeat(auto-fill,minmax(--spacing(16.25),1fr))] tw:gap-1.75';

export const floorButtonClasses = clsx(
  'tw:flex tw:flex-col tw:items-center tw:justify-center tw:gap-0.5',
  'tw:min-h-13',
  'tw:rounded-button',
  'tw:wrap-anywhere',
  'tw:aria-pressed:shadow-chosen tw:aria-pressed:bg-selected tw:aria-pressed:text-accent',
);

export const roomColumn = (unit: Unit) => unit.no.slice(-2);
