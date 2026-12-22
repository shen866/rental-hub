import { clsx } from 'clsx';
import { type ReactNode } from 'react';
import { stickyGroupClasses } from '../../components/ui/styles';
import { GroupBar } from '../../components/ui';

/** 按楼栋或日期展示分组数量，滚动时保留分组标题。 */
export function RecruitGroup({
  title,
  count,
  children,
}: {
  title: string;
  count: string;
  children: ReactNode;
}) {
  return (
    <section className={clsx('tw:mb-card-gap', stickyGroupClasses)}>
      <GroupBar
        title={title}
        count={count}
        className="tw:[--group-top:var(--viewbar-height)]"
      />
      {children}
    </section>
  );
}
