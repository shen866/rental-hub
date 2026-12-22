import { type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/**
 * 空状态。查询成功但没有匹配记录。
 * 子元素说明空列表原因，必要时提示如何放宽条件。
 *
 * @example
 * ```tsx
 * <Empty>暂无符合条件的房间</Empty>
 * ```
 */
export function Empty({
  children,
  icon = 'Folder',
  action,
}: {
  children: ReactNode;
  icon?: IconName;
  action?: ReactNode;
}) {
  return (
    <div className="tw:text-center tw:text-secondary tw:py-9 tw:px-lg tw:text-body-size tw:leading-[1.6]">
      <Icon
        className="tw:block tw:mx-auto tw:mb-sm tw:opacity-70"
        name={icon}
        size={28}
      />
      {children}
      {action}
    </div>
  );
}
