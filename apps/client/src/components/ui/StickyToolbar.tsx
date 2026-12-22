import type { ComponentProps } from 'react';
import { stickyToolbarClasses } from './controlStyles';

/** 吸顶工具栏。列表筛选或搜索区随手滚动保留，className 决定内部布局。 */
export function StickyToolbar({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={stickyToolbarClasses + (className ? ' ' + className : '')}
      {...props}
    />
  );
}
