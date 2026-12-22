import { clsx } from 'clsx';
import { surfaceClasses } from './layoutStyles';
import styles from './controlStyles.module.css';

export const linkClasses =
  'tw:text-accent tw:text-label tw:font-medium tw:rounded-button';
export const softButtonClasses = clsx(
  styles.softButton,
  'tw:border tw:border-current/35',
  'tw:py-0 tw:font-[550] tw:rounded-control tw:bg-selected tw:text-accent',
);
export const symbolClasses = clsx(
  'tw:w-10.5 tw:h-10.5',
  'tw:bg-selected tw:rounded-group',
  'tw:text-accent',
  'tw:grid tw:place-items-center tw:relative tw:flex-none',
);
export const headerIconClasses = clsx(
  'tw:min-w-0 tw:p-0 tw:w-9.5 tw:h-10.5',
  'tw:rounded-button',
  'tw:font-normal tw:text-accent',
  'tw:gap-1.75 tw:flex-none',
  'tw:max-panel:w-8.25',
  'tw:[&_svg]:block tw:[&_svg]:flex-none',
);
export const optionClasses = clsx(
  surfaceClasses,
  'tw:justify-between',
  'tw:text-left tw:text-text',
  'tw:py-md tw:px-lg',
  'tw:[&_small]:block tw:[&_small]:font-normal',
  'tw:aria-pressed:text-accent tw:aria-pressed:bg-selected tw:aria-pressed:border-accent',
);
export const primaryClasses = clsx(
  'tw:bg-brand',
  'tw:text-inverse',
  'tw:enabled:hover:brightness-90 tw:enabled:hover:bg-hover tw:enabled:hover:opacity-100',
  'tw:enabled:active:bg-pressed',
);
export const stickyToolbarClasses = clsx(
  'tw:sticky tw:top-0 tw:z-4',
  'tw:bg-page',
  'tw:-mt-1.5 tw:pt-1.5 tw:pb-[var(--toolbar-bottom,--spacing(1.5))]',
);
export const flatButtonClasses = styles.flatButtons;

export const searchInputClasses = clsx(
  'tw:flex-1',
  'tw:min-w-0 tw:w-0 tw:py-2.5',
  'tw:leading-[1.45]',
  'tw:placeholder:text-secondary',
  'tw:max-narrow:text-caption',
);
