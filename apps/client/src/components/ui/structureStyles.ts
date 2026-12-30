import { clsx } from 'clsx';
import styles from './structureStyles.module.css';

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

const stickyBase = 'tw:sticky tw:bg-(--sticky-bg) tw:shadow-sticky-edge';
export const stickyBackground = {
  page: clsx(stickyBase, 'tw:[--sticky-bg:var(--page)]'),
  surface: clsx(stickyBase, 'tw:[--sticky-bg:var(--surface)]'),
  selected: clsx(stickyBase, 'tw:[--sticky-bg:var(--selected)]'),
};
