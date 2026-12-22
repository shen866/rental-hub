import { flatButtonClasses } from '../ui/controlStyles';

export const heroClasses = [
  flatButtonClasses,
  'tw:rounded-card',
  'tw:text-inverse tw:bg-dashboard tw:relative tw:overflow-hidden tw:p-card-pad',
  ' tw:max-desktop:rounded-[var(--card-radius)] tw:max-desktop:w-full',
  'tw:shadow-card',
].join(' ');

export const apartmentHeaderClasses =
  'tw:bg-apt tw:text-inverse tw:rounded-card tw:p-card-pad tw:shadow-card tw:wrap-anywhere tw:[&_p]:text-inverse tw:[&_p]:mt-xs tw:[--text:var(--inverse)] tw:[--secondary:var(--on-banner)]';
