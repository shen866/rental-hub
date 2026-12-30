import { clsx } from 'clsx';
import styles from './layoutStyles.module.css';
export const surfaceClasses =
  'tw:min-w-0 tw:border-0 tw:bg-[var(--card-background,var(--surface))] tw:shadow-card tw:rounded-card';
export const cardClasses = clsx(surfaceClasses, 'tw:p-card-pad');
export const listCardClasses = styles.listCard;
export const cardTriggerClasses = clsx(
  styles.cardTrigger,
  'tw:hover:opacity-100 tw:active:opacity-100 tw:active:transform-none',
  "tw:static tw:after:absolute tw:after:inset-0 tw:after:content-['']",
);
export const rowClasses = 'tw:flex tw:items-center tw:justify-between';
export const betweenClasses = clsx(rowClasses, 'tw:gap-md');
export const actionRowClasses =
  'tw:flex tw:gap-sm tw:flex-wrap tw:[&_button]:px-2.5 tw:[&_button]:bg-page';
export const stackLayoutClasses =
  'tw:grid tw:grid-cols-1 tw:content-start tw:[main_&>*]:min-w-0 tw:when-hidden:hidden';
export const stackClasses = clsx(stackLayoutClasses, 'tw:gap-card-gap');
export const lineClasses = clsx(rowClasses, 'tw:[main_&]:flex-wrap tw:gap-sm');
export const summaryClasses = styles.summary;

export const drawerBodyPadding =
  'tw:pt-(--panel-gap) tw:px-(--panel-x) tw:pb-[max(var(--lg),env(safe-area-inset-bottom))]';
export const drawerFooterClasses = clsx(
  styles.footer,
  'tw:flex-none tw:grid tw:gap-sm tw:bg-surface tw:divider-t tw:p-[var(--bar-y)_var(--panel-x)_var(--bar-bottom)]',
);
