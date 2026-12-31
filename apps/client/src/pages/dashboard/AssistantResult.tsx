import type { AssistantCardDto } from '@rental-hub/api-client';
import { clsx } from 'clsx';
import { Button, Icon } from '../../components/ui';
import { money } from '../../lib/money';

export function AssistantResult({
  card,
  open,
}: {
  card: AssistantCardDto;
  open?: () => void;
}) {
  const { id, name, covered, total, metrics, status } = card;
  const [first, second] = metrics ?? [];
  const vacancy = id === 'vacancy';
  const bill = id === 'receivables';
  const valid = status === 'ok' && first;
  const ratio =
    valid && vacancy && second?.value > 0
      ? first.value / second.value
      : undefined;
  const primary = bill && second ? second : first;
  const secondary = bill ? first : second;
  return (
    <article className="tw:py-sm tw:flex tw:gap-md tw:items-start tw:text-left">
      <span
        className={clsx(
          'tw:grid tw:place-items-center tw:size-10 tw:shrink-0 tw:rounded-control',
          !valid
            ? 'tw:bg-page tw:text-secondary'
            : bill
              ? 'tw:bg-success-bg tw:text-success-fg'
              : vacancy
                ? 'tw:bg-selected tw:text-accent'
                : 'tw:bg-warning-bg tw:text-warning-fg',
        )}
      >
        <Icon name={bill ? 'Charge' : vacancy ? 'Door' : 'Calendar'} />
      </span>
      <div className="tw:min-w-0 tw:flex-1 tw:tabular-nums">
        <div className="tw:flex tw:flex-wrap tw:gap-xs tw:items-center tw:justify-between">
          <strong>{name}</strong>
          {valid && (
            <small className="tw:text-secondary">
              覆盖 {covered}/{total} 栋
            </small>
          )}
        </div>
        {valid ? (
          <>
            <div className="tw:flex tw:flex-wrap tw:items-baseline tw:gap-x-sm tw:mt-xs tw:wrap-anywhere">
              {!bill && <span className="tw:text-label">{primary.label} </span>}
              <strong className="tw:text-display tw:leading-tight">
                {primary.unit === '元' ? money(primary.value) : primary.value}
              </strong>
              {primary.unit !== '元' && (
                <span className="tw:text-label"> {primary.unit}</span>
              )}
              {secondary && (
                <span className="tw:text-label tw:text-secondary">
                  {secondary.label} {secondary.value} {secondary.unit}
                </span>
              )}
            </div>
            {ratio !== undefined && (
              <div className="tw:flex tw:items-center tw:gap-md tw:mt-xs">
                <span
                  aria-hidden="true"
                  className="tw:h-1.5 tw:flex-1 tw:overflow-hidden tw:rounded-full tw:bg-divider"
                >
                  <span
                    className="tw:block tw:h-full tw:bg-accent tw:rounded-full"
                    style={{ width: ratio * 100 + '%' }}
                  />
                </span>
                <small className="tw:text-secondary">
                  空房占比 {Number((ratio * 100).toFixed(1))}%
                </small>
              </div>
            )}
            <div className="tw:flex tw:items-center tw:flex-wrap tw:justify-between tw:gap-x-sm">
              <small className="tw:text-secondary">
                {id === 'today' ? '租约提醒' : '工作台经营摘要'}
              </small>
              {open && (
                <Button appearance="link" size="compact" onClick={open}>
                  {id === 'today' ? '查看近期到期与退房' : '查看' + name}
                  <Icon name="Right" size={14} />
                </Button>
              )}
            </div>
          </>
        ) : (
          <p className="tw:mt-xs tw:text-label tw:text-secondary">
            {status === 'unavailable'
              ? '当前范围无可查看数据'
              : status === 'incomplete'
                ? '读取不完整，未统计'
                : '查询失败，请稍后重试'}
          </p>
        )}
      </div>
    </article>
  );
}
