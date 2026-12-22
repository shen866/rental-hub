import { surfaceClasses } from './layoutStyles';

export const linkClasses =
  'tw:text-accent tw:text-label tw:font-medium tw:rounded-button';
export const softButtonClasses =
  'tw:[:where(&)]:px-lg tw:py-0 tw:[:where(&)]:min-h-10.5 tw:font-[550] tw:rounded-control tw:bg-selected tw:text-accent';
export const symbolClasses =
  'tw:w-10.5 tw:h-10.5 tw:bg-selected tw:text-accent tw:grid tw:place-items-center tw:relative tw:rounded-group tw:flex-none';
export const headerIconClasses =
  'tw:min-w-0 tw:rounded-button tw:font-normal tw:p-0 tw:gap-1.75 tw:w-9.5 tw:h-10.5 tw:text-accent tw:flex-none tw:max-panel:w-8.25 tw:[&_svg]:block tw:[&_svg]:flex-none';
export const optionClasses =
  surfaceClasses +
  ' tw:justify-between tw:text-left tw:text-text tw:py-md tw:px-lg tw:[&_small]:block tw:[&_small]:font-normal tw:aria-pressed:text-accent tw:aria-pressed:bg-selected tw:aria-pressed:border-accent';
export const primaryClasses =
  'tw:bg-brand tw:text-inverse tw:enabled:hover:brightness-90 tw:enabled:hover:bg-hover tw:enabled:hover:opacity-100 tw:enabled:active:bg-pressed';
export const stickyToolbarClasses =
  'tw:sticky tw:top-0 tw:z-4 tw:bg-page tw:-mt-1.5 tw:pt-1.5 tw:pb-[var(--toolbar-bottom,--spacing(1.5))]';
export const flatButtonClasses =
  'tw:[:where(&_button)]:text-inherit tw:[:where(&_button)]:min-w-0 tw:[:where(&_button)]:font-normal tw:[:where(&_button)]:p-0 tw:[:where(&_button)]:gap-1.75 tw:[:where(&_button)]:rounded-button';

export const searchInputClasses =
  'tw:flex-1 tw:min-w-0 tw:w-0 tw:leading-[1.45] tw:py-2.5 tw:placeholder:text-secondary tw:max-narrow:text-caption';
