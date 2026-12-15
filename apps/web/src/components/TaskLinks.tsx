import { RightOutline } from 'antd-mobile-icons';
import { BusinessLink } from '../lib/businessRoutes';

/** 在窄屏提供同组任务的直接入口，桌面由侧栏承载。 */
export default function TaskLinks({
  label,
  items,
}: {
  label: string;
  items: { path: string; label: string }[];
}) {
  if (!items.length) return null;
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-wrap items-stretch bg-surface card-frame lg:hidden"
    >
      {items.map((item) => (
        <BusinessLink
          key={item.path}
          to={item.path}
          className="flex min-h-11 flex-1 items-center justify-center gap-1 text-ui-secondary whitespace-nowrap px-2 no-underline text-brand-ink active:bg-surface-info relative [&+&]:before:absolute [&+&]:before:left-0 [&+&]:before:h-4 [&+&]:before:w-px [&+&]:before:bg-line"
        >
          {item.label}
          <RightOutline className="text-ui-meta" aria-hidden="true" />
        </BusinessLink>
      ))}
    </div>
  );
}
