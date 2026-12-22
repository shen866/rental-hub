import { clsx } from 'clsx';
import { betweenClasses } from './layoutStyles';
import styles from './structureStyles.module.css';

export const groupBarClasses = clsx(
  betweenClasses,
  'tw:sticky tw:top-[var(--group-top,0)] tw:z-2 tw:bg-page tw:min-h-submit tw:py-0 tw:px-xs',
  'tw:[&_button]:text-left tw:[&_button]:wrap-anywhere',
);
// 顶部留白随页头滚走，所有吸顶工具栏都以滚动容器的上沿为起点。
export const mainContentClasses = clsx(
  styles.content,
  'tw:max-w-330 tw:m-auto',
  'tw:max-desktop:max-w-175',
);
export const mainFrameClasses = clsx(
  styles.frame,
  'tw:h-dvh tw:overscroll-contain',
  'tw:ml-54.5 tw:px-[clamp(--spacing(6),3.3vw,--spacing(14))] tw:pb-submit',
  'tw:max-wide:ml-43.5 tw:max-wide:px-xl',
  'tw:max-desktop:m-0 tw:max-desktop:px-lg tw:max-desktop:pb-23.5',
  'tw:max-compact-wide:px-2.5',
);
export const stickyGroupClasses = 'tw:min-w-0 tw:self-start';
