import { clsx } from 'clsx';
import { Button } from '../../components/ui';
/** 同一流水行根据资金方向显示符号和颜色。 */
export function FlowRow({
  title,
  detail,
  date,
  amount,
  income,
  open,
}: {
  title: string;
  detail: string;
  date: string;
  amount: string;
  income: boolean;
  open: () => void;
}) {
  return (
    <Button
      appearance="plain"
      className={clsx(
        'tw:w-full',
        'tw:text-text tw:text-left',
        'tw:flex tw:justify-between tw:items-center tw:gap-2.5',
        'tw:[padding:var(--row-pad)] tw:border-t tw:border-divider',
        'tw:first:border-0',
      )}
      onClick={open}
    >
      <span
        className={clsx(
          'tw:grid tw:gap-0.75 tw:flex-1',
          'tw:min-w-0',
          'tw:wrap-anywhere tw:font-normal',
          'tw:tablet:grid-cols-[1.3fr_1fr] tw:tablet:gap-x-md tw:tablet:items-center',
        )}
      >
        <b className="tw:text-control-size tw:max-narrow:text-label">{title}</b>
        <small className="tw:tablet:text-label">
          {detail} · {date}
        </small>
      </span>
      <strong
        className={clsx(
          'tw:tabular-nums tw:max-w-1/2 tw:wrap-anywhere tw:text-right',
          income ? 'tw:text-income-fg' : 'tw:text-error-fg',
        )}
      >
        {income ? '+' : ''}
        {amount}
      </strong>
    </Button>
  );
}
