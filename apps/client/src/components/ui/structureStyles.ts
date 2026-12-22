import { betweenClasses } from './layoutStyles';

export const groupBarClasses = [
  betweenClasses,
  'tw:sticky tw:top-[var(--group-top,0)] tw:z-2 tw:bg-page tw:min-h-submit tw:py-0 tw:px-xs',
  'tw:[&_button]:text-left tw:[&_button]:wrap-anywhere',
].join(' ');
// 顶部留白随页头滚走，所有吸顶工具栏都以滚动容器的上沿为起点。
export const mainContentClasses = [
  'tw:max-w-330 tw:m-auto',
  'tw:max-desktop:max-w-175',

  'tw:has-[>[data-timeline]]:w-full tw:has-[>[data-timeline]]:my-0 tw:has-[>[data-timeline]]:flex tw:has-[>[data-timeline]]:flex-col',
  'tw:has-[>[data-timeline]]:min-h-0 tw:has-[>[data-timeline]]:flex-1 tw:[&:has(>[data-timeline])>:not([data-timeline])]:flex-none',
].join(' ');
export const mainFrameClasses = [
  'tw:h-dvh tw:overscroll-contain',
  'tw:ml-54.5 tw:px-[clamp(--spacing(6),3.3vw,--spacing(14))] tw:pb-submit',
  'tw:max-wide:ml-43.5 tw:max-wide:px-xl',
  'tw:max-desktop:m-0 tw:max-desktop:px-lg tw:max-desktop:pb-23.5',
  'tw:max-compact-wide:px-2.5',

  'tw:has-[[data-timeline]]:flex tw:has-[[data-timeline]]:flex-col tw:has-[[data-timeline]]:pb-lg',
  'tw:max-desktop:has-[[data-timeline]]:pb-[calc(--spacing(17.25)+max(--spacing(1.5),env(safe-area-inset-bottom)))]',
].join(' ');
export const stickyGroupClasses = 'tw:min-w-0 tw:self-start';
