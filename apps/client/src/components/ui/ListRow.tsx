import { clsx } from 'clsx';
import { type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { symbolClasses } from './controlStyles';

/**
 * 列表操作行。设置或功能目录中的单个入口。
 * 点击整行执行 onClick，可用 description 和 tail 补充说明。需要从选项中取值时使用 Choice。
 *
 * @example
 * ```tsx
 * <ListRow title="成员管理" onClick={openTeam} />
 * ```
 */
export function ListRow({
  icon,
  title,
  description,
  tail,
  onClick,
}: {
  icon?: IconName;
  title: string;
  description?: ReactNode;
  tail?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      data-list-row=""
      className={clsx(
        'tw:w-full tw:py-md tw:px-0 tw:min-h-15 tw:min-w-0',
        'tw:text-left tw:text-inherit tw:font-normal',
        'tw:justify-start tw:gap-md',
        'tw:rounded-none',
        'tw:[&+[data-list-row]]:divider-t',
        'tw:hover:opacity-100 tw:hover:bg-selected',
      )}
      type="button"
      onClick={onClick}
    >
      {icon && (
        <span className={symbolClasses}>
          <Icon name={icon} />
        </span>
      )}
      <span className="tw:flex-1 tw:min-w-0 tw:wrap-anywhere">
        <b className="tw:text-body-size tw:font-semibold">{title}</b>
        {description && (
          <small className="tw:block tw:mt-0.75 tw:font-normal">
            {description}
          </small>
        )}
      </span>
      <span className="tw:font-semibold tw:text-label">{tail}</span>
      <span className="tw:text-secondary tw:flex-none">
        <Icon name="Right" size={15} />
      </span>
    </button>
  );
}
