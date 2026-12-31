import { clsx } from 'clsx';
import { flatButtonClasses } from '@rental-hub/ui/styles';

export const heroClasses = clsx(
  flatButtonClasses,
  'tw:rounded-card',
  'tw:text-inverse tw:bg-dashboard tw:relative tw:overflow-hidden tw:p-card-pad',
  'tw:max-desktop:rounded-[var(--card-radius)] tw:max-desktop:w-full',
  'tw:shadow-card',
);

export const apartmentHeaderClasses = clsx(
  'tw:bg-apt tw:rounded-card tw:shadow-card tw:[--text:var(--inverse)]',
  'tw:[--secondary:var(--on-banner)]',
  'tw:text-inverse tw:wrap-anywhere',
  'tw:p-card-pad',
  'tw:[&_p]:text-inverse tw:[&_p]:mt-xs',
);
