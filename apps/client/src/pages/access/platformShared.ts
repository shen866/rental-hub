import { read } from '../../lib/read';

export type Can = (grant: string) => boolean;
export const reason = (f: FormData) => read(f, 'reason');

export const accountPanelClasses =
  'tw:[--card-background:var(--account-panel)] tw:text-inverse tw:[&_p]:text-(color:--on-banner) tw:[&_p]:mt-xs tw:wrap-anywhere';
