import type { ReactNode } from 'react';
import { Card } from './Card';

/** 同一主题的设置共用一张卡片，标题和可选操作留在卡片外。 */
export function SettingGroup({
  title,
  action,
  children,
  flush,
  stack,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  stack?: boolean;
}) {
  return (
    <section>
      <div className="tw:mb-sm tw:flex tw:items-center tw:justify-between tw:gap-xs">
        <h2 className="tw:text-label tw:text-secondary">{title}</h2>
        {action}
      </div>
      <Card flush={flush} stack={stack}>
        {children}
      </Card>
    </section>
  );
}
