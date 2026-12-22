import type { Tone } from './Matrix/roomMatrix';
import { Icon, type IconName } from '../ui/Icon';

/**
 * 详情摘要。详情抽屉同时显示对象、状态和指标。
 * 传 kind、icon、title、description 和 tag，补充信息放在子元素中。
 * 房间、租约和客户详情共用摘要标题，状态标签由业务提供。
 *
 * @example
 * ```tsx
 * <DetailSummary kind={kind} title={title} description={description} icon={icon} tag={tag}>{children}</DetailSummary>
 * ```
 */
export function DetailSummary({
  actions,
  kind,
  roomTone,
  title,
  description,
  icon,
  tag,
  children,
}: {
  actions?: React.ReactNode;
  roomTone?: Tone;
  kind: 'unit' | 'lease' | 'prospect' | 'fin';
  title: React.ReactNode;
  description?: React.ReactNode;
  icon: IconName;
  tag?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const colors = {
    unit: 'tw:bg-(--tone) tw:[--inverse:var(--solid)]',
    fin: 'tw:bg-fin',
    lease: 'tw:bg-lease',
    prospect: 'tw:bg-prospect',
  };
  return (
    <div
      data-drawer-surface=""
      data-tone={roomTone}
      className={
        ' ' +
        colors[kind] +
        ' tw:text-inverse tw:rounded-card tw:shadow-card tw:p-card-pad tw:wrap-anywhere tw:[&>[data-summary-row]]:flex-wrap tw:[&>[data-summary-row]]:gap-xs tw:[&>[data-summary-row]]:mt-md tw:[&>[data-summary-row]]:text-caption tw:[&>[data-summary-row]]:text-inverse/85 tw:[&_small]:text-inverse/85 tw:[&_b]:font-medium tw:[&_b]:text-right tw:[&_b]:text-inverse'
      }
    >
      <div className="tw:flex tw:items-center tw:gap-sm">
        <span
          className={
            'tw:max-[361px]:hidden tw:grid tw:place-items-center tw:size-10.5 tw:shrink-0 tw:rounded-group ' +
            (roomTone
              ? 'tw:bg-inverse/10 tw:text-inverse'
              : 'tw:bg-selected tw:text-accent')
          }
        >
          <Icon name={icon} />
        </span>
        <div className="tw:min-w-0 tw:grow">
          <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-xs">
            <h3>{title}</h3>
            {tag}
          </div>
          {description && <small>{description}</small>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}
