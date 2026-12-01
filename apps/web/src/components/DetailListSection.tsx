import type { ReactNode } from 'react';
import layoutStyles from '../styles/layout.module.css';

/** 详情中的记录列表直接铺在页面上，滚动时保留列表的标题与操作。 */
export default function DetailListSection({
  title,
  extra,
  children,
  headingClassName = '',
}: {
  title: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  headingClassName?: string;
}) {
  return (
    <section>
      <div
        className={`${layoutStyles.detailListToolbar} ${layoutStyles.detailListHeading} ${headingClassName}`}
      >
        <h2>{title}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}
