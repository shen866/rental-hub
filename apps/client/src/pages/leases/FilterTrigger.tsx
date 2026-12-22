import { clsx } from 'clsx';
import { Button } from '../../components/ui';
/** 列表和选房抽屉的筛选入口共享选中状态。 */
export function FilterTrigger({
  count = 0,
  open,
  inline = false,
}: {
  count?: number;
  open: () => void;
  inline?: boolean;
}) {
  return (
    <Button
      icon="Filter"
      appearance="plain"
      type="button"
      aria-haspopup="dialog"
      className={clsx(
        'tw:flex tw:items-center tw:gap-xs',
        'tw:text-label tw:text-accent tw:whitespace-nowrap',
        'tw:rounded-control',
        'tw:hover:bg-selected',
        'tw:max-phone-wide:text-caption',
        inline ? 'tw:px-1.25' : 'tw:font-normal tw:min-h-10 tw:px-2.5',
        count ? 'tw:bg-selected' : '',
      )}
      onClick={open}
    >
      筛选{count > 0 && ' ' + count}
    </Button>
  );
}
