import { clsx } from 'clsx';
import { surfaceClasses, symbolClasses } from '../components/ui/styles';
import { Button, Icon } from '../components/ui';

export function PortfolioOption({
  title,
  summary,
  names,
  active,
  onClick,
  all,
}: {
  title: string;
  summary: string;
  names?: string[];
  active: boolean;
  onClick: () => void;
  all?: boolean;
}) {
  return (
    <Button
      appearance="plain"
      className={clsx(
        surfaceClasses,
        'tw:text-inherit tw:font-normal tw:text-left',
        'tw:w-full tw:py-3.5 tw:px-lg',
        'tw:flex tw:items-center tw:gap-md',
        portfolioOptionStyle,
        'tw:group',
      )}
      aria-label={summary ? title + ' ' + summary : title}
      aria-pressed={active}
      onClick={onClick}
    >
      <span
        className={clsx(
          symbolClasses,
          'tw:rounded-xl tw:bg-selected',
          'tw:text-accent',
          'tw:flex-none',
          'tw:group-aria-pressed:bg-accent tw:group-aria-pressed:text-inverse',
        )}
      >
        <Icon
          className="tw:flex-none"
          name={all ? 'Building' : 'Layers'}
          size={23}
        />
      </span>
      <span className="tw:flex-1 tw:min-w-0 tw:grid tw:gap-xs tw:min-w-0 tw:wrap-anywhere">
        <b>{title}</b>
        <small className="tw:text-caption tw:text-secondary tw:leading-[1.45]">
          {summary}
        </small>
        {names?.length ? (
          <small
            className={clsx(
              'tw:text-caption tw:text-secondary tw:leading-[1.45]',
              'tw:-webkit-box tw:[-webkit-line-clamp:2] tw:[-webkit-box-orient:vertical]',
              'tw:overflow-hidden',
            )}
          >
            {names.join('、')}
          </small>
        ) : null}
      </span>
      {active && (
        <span className="tw:text-accent tw:flex tw:items-center tw:gap-0.75 tw:text-micro tw:flex-none">
          <Icon className="tw:flex-none" name="Check" size={16} />
          当前
        </span>
      )}
    </Button>
  );
}
const portfolioOptionStyle = clsx(
  'tw:hover:bg-selected',
  'tw:active:opacity-72',
  'tw:aria-pressed:shadow-option tw:aria-pressed:bg-selected',
  'tw:max-phone-wide:p-md tw:max-phone-wide:gap-sm',
);
