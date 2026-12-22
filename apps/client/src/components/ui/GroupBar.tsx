import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import { groupBarClasses } from './structureStyles';

/** 吸顶分组头。按公寓或楼层分组的列表共用同一行名称与数量。 */
export function GroupBar({
  title,
  count,
  className,
}: {
  title: ReactNode;
  count: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx(groupBarClasses, className)}>
      <h3 className="tw:text-row-title tw:leading-[1.4] tw:font-semibold">
        {title}
      </h3>
      <small className="tw:flex-none">{count}</small>
    </div>
  );
}
