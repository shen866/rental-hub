import { clsx } from 'clsx';
import { softButtonClasses } from '../../components/ui/styles';
import { Button, Icon } from '../../components/ui';

/** 在租列表统一展示当前经营范围的到期和待退数量。 */
export function LeaseReminder({
  expiring,
  checkouts,
  open,
}: {
  expiring?: number;
  checkouts?: number;
  open: () => void;
}) {
  return (
    <Button
      appearance="plain"
      className={clsx(
        softButtonClasses,
        'tw:mt-2.5 tw:text-label tw:justify-start tw:px-md tw:gap-1.75 tw:max-narrow:text-micro tw:w-full',
      )}
      onClick={open}
    >
      <Icon name="Bell" size={18} />7 天内到期 {expiring ?? '—'} 份 · 待退房{' '}
      {checkouts ?? '—'} 份
      <span className="tw:ml-auto tw:flex tw:text-secondary tw:flex-none">
        <Icon name="Right" size={15} />
      </span>
    </Button>
  );
}
