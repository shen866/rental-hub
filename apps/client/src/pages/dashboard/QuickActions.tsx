import { clsx } from 'clsx';
import { surfaceClasses, symbolClasses } from '../../components/ui/styles';
import { Badge, Button, Icon, type Action } from '../../components/ui';

const columns = ['tw:grid-cols-1', 'tw:grid-cols-2', 'tw:grid-cols-3'];

/** 工作台快捷入口。桌面放在右列顶部，手机接在待办概览下方。 */
export function QuickActions({ items }: { items: Action[] }) {
  return (
    <div
      className={clsx(
        surfaceClasses,
        'tw:grid tw:py-md tw:px-xs tw:self-start tw:max-desktop:w-full',
        'tw:desktop:col-start-2 tw:desktop:row-start-1 tw:max-desktop:mt-card-gap',
        columns[items.length - 1] ?? 'tw:grid-cols-4',
      )}
    >
      {items.map(({ id, disabled, icon, label, count, onClick }) => (
        <Button
          appearance="plain"
          className={clsx(
            'tw:text-inherit tw:font-normal tw:text-caption tw:whitespace-nowrap',
            'tw:p-0 tw:min-w-0',
            'tw:rounded-button',
            'tw:focus-visible:outline-accent',
            'tw:hover:bg-selected tw:hover:opacity-100',
            'tw:flex-col tw:gap-2.25',
            'tw:max-desktop:gap-1.25',
            'tw:max-panel:text-micro',
          )}
          key={id}
          disabled={disabled}
          onClick={onClick}
        >
          <span
            className={clsx(
              symbolClasses,
              'tw:max-desktop:w-8.5 tw:max-desktop:h-8.5 tw:max-desktop:[background:none]',
            )}
          >
            <Icon name={icon} size={23} />
            <Badge label={count + ' 项待办'} count={count} />
          </span>
          {label}
        </Button>
      ))}
    </div>
  );
}
