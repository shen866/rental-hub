import { clsx } from 'clsx';
import { Icon, type IconName } from '@rental-hub/ui';
import styles from './DetailSummary.module.css';

/**
 * 详情摘要。详情抽屉同时显示对象、状态和指标。
 * 传 kind、icon、title、description 和 tag，补充信息放在子元素中。
 * 公寓、房间、租约和客户详情共用摘要标题，状态标签由业务提供。
 *
 * @example
 * ```tsx
 * <DetailSummary kind={kind} title={title} description={description} icon={icon} tag={tag}>{children}</DetailSummary>
 * ```
 */
export function DetailSummary({
  actions,
  kind,
  title,
  description,
  icon,
  tag,
  children,
}: {
  actions?: React.ReactNode;
  kind: 'apt' | 'unit' | 'lease' | 'prospect' | 'fin';
  title: React.ReactNode;
  description?: React.ReactNode;
  icon: IconName;
  tag?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const colors = {
    apt: 'tw:bg-apt',
    unit: 'tw:bg-unit',
    fin: 'tw:bg-fin',
    lease: 'tw:bg-lease',
    prospect: 'tw:bg-prospect',
  };
  return (
    <div
      data-drawer-surface=""
      className={clsx(
        styles.summary,
        colors[kind],
        'tw:text-inverse tw:rounded-card tw:shadow-card tw:p-card-pad tw:wrap-anywhere',
      )}
    >
      <div className="tw:flex tw:items-center tw:gap-sm">
        <span
          className={clsx(
            'tw:max-[361px]:hidden tw:grid tw:place-items-center tw:size-10.5 tw:shrink-0 tw:rounded-group',
            kind === 'unit' || kind === 'apt'
              ? 'tw:bg-inverse/10 tw:text-inverse'
              : 'tw:bg-selected tw:text-accent',
          )}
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
