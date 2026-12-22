import { clsx } from 'clsx';
import { type ReactNode } from 'react';

export function TabBar({
  children,
  label = '主导航',
}: { children: ReactNode } & { label?: string }) {
  return (
    <nav
      className={clsx(
        'tw:fixed tw:flex tw:flex-col tw:gap-1.75 tw:z-7',
        'tw:[inset:0_auto_0_0] tw:bg-surface tw:divider-r',
        'tw:w-54.5 tw:pt-7.5 tw:px-lg tw:pb-5.5',
        'tw:max-wide:w-43.5 tw:max-wide:px-2.5',
        'tw:max-desktop:[inset:auto_0_0] tw:max-desktop:w-auto tw:max-desktop:border-0',
        'tw:max-desktop:divider-t',
        'tw:max-desktop:[background:color-mix(in_srgb,var(--surface)_91%,transparent)]',
        'tw:max-desktop:backdrop-blur-nav tw:max-desktop:flex-row',
        'tw:max-desktop:p-[--spacing(1.25)_0_max(--spacing(1.5),env(safe-area-inset-bottom))]',
        'tw:max-desktop:gap-0',
        'tw:desktop:overflow-y-auto',
        'tw:[&_svg]:block',
      )}
      aria-label={label}
    >
      {children}
    </nav>
  );
}
