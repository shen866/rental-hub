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
      <svg
        className="tw:max-phone-wide:hidden"
        width="17"
        height="17"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      >
        <path d="M2 6h4m4 0h8M2 14h8m4 0h4" />
        <circle cx="8" cy="6" r="2" />
        <circle cx="12" cy="14" r="2" />
      </svg>
      筛选{count > 0 && ' ' + count}
    </Button>
  );
}
