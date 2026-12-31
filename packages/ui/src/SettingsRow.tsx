import type { ReactNode } from 'react';
import { clsx } from 'clsx';
import { Disclosure } from './Disclosure';
import { Icon, type IconName } from './Icon';

/** 管理对象的摘要始终可读，展开后才进入操作区。 */
export function SettingsRow({
  title,
  icon,
  description,
  status,
  children,
  inline = false,
}: {
  title: string;
  icon: IconName;
  description?: ReactNode;
  status?: ReactNode;
  children: ReactNode;
  inline?: boolean;
}) {
  return (
    <Disclosure
      card={!inline}
      summaryVariant="plain"
      className={clsx(
        inline ? 'tw:group/inner' : 'tw:group/row',
        'tw:min-w-0 tw:wrap-anywhere tw:[&>summary]:list-none tw:[&>summary::-webkit-details-marker]:hidden',
        inline && 'tw:divider-t tw:pt-md',
      )}
      summary={
        <span className="tw:flex tw:items-center tw:gap-sm tw:cursor-pointer">
          <span
            className={clsx(
              'tw:grid tw:shrink-0 tw:place-items-center tw:text-accent',
              !inline && 'tw:size-10 tw:rounded-control tw:bg-selected',
            )}
          >
            <Icon name={icon} size={inline ? 18 : 21} />
          </span>
          <span className="tw:min-w-0 tw:flex-1">
            <strong className="tw:block tw:text-body-size">{title}</strong>
            {description && (
              <span className="tw:mt-xs tw:block tw:text-caption tw:text-secondary tw:tabular-nums">
                {description}
              </span>
            )}
          </span>
          {status}
          <Icon
            name="Down"
            size={15}
            className={clsx(
              'tw:shrink-0 tw:text-secondary',
              inline
                ? 'tw:group-open/inner:rotate-180'
                : 'tw:group-open/row:rotate-180',
            )}
          />
        </span>
      }
    >
      <div className="tw:mt-md tw:grid tw:min-w-0 tw:gap-md">{children}</div>
    </Disclosure>
  );
}
