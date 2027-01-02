import { clsx } from 'clsx';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@rental-hub/ui';
import { money } from '../../lib/money';
import { monthLabel } from '../../lib/today';

import { Skeleton } from './Skeleton';
import styles from './MonthlyReportCard.module.css';

type Totals = { profit: number; cash: number; remaining: number };

export function MonthlyReportCard({
  period,
  only,
  loading,
  totals,
  children,
}: {
  period: string;
  only: boolean;
} & (
  | { loading: true; totals?: never; children?: never }
  | { loading?: false; totals?: Totals; children: ReactNode }
)) {
  const [expanded, setExpanded] = useState(only);
  const body = useId();
  const metrics = (loading || totals) && [
    { label: '经营毛利', value: totals && money(totals.profit) },
    { label: '现金净流入', value: totals && money(totals.cash) },
    { label: '到期未收', value: totals && money(totals.remaining) },
  ];
  return (
    <section
      aria-busy={!!loading}
      data-expanded={expanded}
      className={clsx(
        styles.report,
        'tw:relative tw:isolate tw:min-w-0 tw:rounded-card',
        'tw:w-full tw:wrap-anywhere tw:tabular-nums',
        !only && 'tw:max-desktop:mt-card-gap',
      )}
    >
      <Button
        appearance="plain"
        disabled={loading}
        aria-description={loading ? '正在加载经营月报' : undefined}
        aria-expanded={expanded}
        aria-controls={body}
        onClick={() => setExpanded(!expanded)}
        className={clsx(
          'tw:w-full tw:px-card-pad tw:py-sm tw:gap-sm tw:text-inherit tw:whitespace-nowrap',
          'tw:disabled:opacity-100 tw:rounded-card tw:focus-visible:-outline-offset-4 tw:active:transform-none tw:hover:opacity-100',
        )}
      >
        <strong className="tw:text-body-size">经营月报</strong>
        <time
          dateTime={period}
          className="tw:shrink-0 tw:text-secondary tw:text-caption"
        >
          <span className="tw:max-panel:hidden">{monthLabel(period)}</span>
          <span className="tw:panel:hidden">{Number(period.slice(5))}月</span>
        </time>
        <span
          className={clsx(
            'tw:ml-auto tw:min-w-0 tw:truncate tw:text-caption tw:text-secondary',
            'tw:motion-safe:transition-all tw:motion-safe:duration-200',
            expanded && 'tw:opacity-0 tw:translate-y-1',
          )}
          aria-hidden={expanded}
        >
          {loading ? (
            <Skeleton />
          ) : totals ? (
            <>
              毛利 <b className="tw:text-accent">{money(totals.profit)}</b>
            </>
          ) : (
            '数据不完整'
          )}
        </span>
        {!loading && (
          <span className="tw:shrink-0 tw:text-caption tw:text-accent tw:font-semibold">
            {expanded ? '收起' : '展开'}
          </span>
        )}
      </Button>
      <div
        id={body}
        inert={!expanded}
        className={clsx(
          styles.body,
          'tw:grid',
          expanded ? 'tw:grid-rows-[1fr]' : 'tw:grid-rows-[0fr] tw:invisible',
        )}
      >
        <div className="tw:min-h-0 tw:overflow-hidden">
          <div className="tw:px-card-pad tw:grid tw:gap-sm">
            {metrics && (
              <dl
                className={clsx(
                  styles.metrics,
                  'tw:m-0 tw:grid tw:gap-sm tw:pt-xs tw:pb-sm',
                )}
                data-long={metrics.some(
                  ({ value }) => (value?.length ?? 0) > 10,
                )}
              >
                {metrics.map(({ label, value }, i) => (
                  <div
                    key={label}
                    className={clsx(
                      styles.item,
                      'tw:min-w-0',
                      i === 1 && 'tw:text-center',
                      i === 2 && 'tw:text-right',
                    )}
                  >
                    <dt className="tw:text-caption tw:text-secondary">
                      {label}
                    </dt>
                    <dd
                      className={clsx(
                        'tw:ms-0 tw:mt-xs tw:font-semibold tw:panel:text-section-title tw:text-body-size',
                        i === 0 && 'tw:text-accent',
                      )}
                    >
                      {value ?? <Skeleton />}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <div
              className={clsx(
                styles.item,
                styles.footer,
                'tw:grid tw:gap-sm tw:min-w-0',
              )}
            >
              {loading ? (
                <div className="tw:min-h-hit tw:grid tw:place-items-center">
                  <Skeleton />
                </div>
              ) : (
                children
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
