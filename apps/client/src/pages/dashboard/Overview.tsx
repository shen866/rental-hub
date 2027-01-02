import type { ReactNode } from 'react';
import { clsx } from 'clsx';
import { heroClasses } from '../../components/business/styles';

import { betweenClasses } from '@rental-hub/ui/styles';
import { Button, Icon } from '@rental-hub/ui';

type Metric = {
  label: string;
  value: ReactNode;
  coverage?: string;
  hint?: string;
  onClick: () => void;
};
export function Overview({
  metrics,
  onTasks,
  date,
}: {
  metrics: Metric[];
  onTasks?: () => void;
  date?: string;
}) {
  return (
    <section className={heroClasses}>
      {plan}
      <div className={clsx(betweenClasses, 'tw:relative tw:h-6.25')}>
        <b>今日待办</b>
        {onTasks ? (
          <Button
            className="tw:text-label"
            appearance="plain"
            onClick={onTasks}
          >
            查看任务 <Icon name="Right" size={14} />
          </Button>
        ) : (
          <time>{date}</time>
        )}
      </div>
      <div className="tw:grid tw:grid-cols-[1fr_1.5fr_1fr] tw:relative tw:mt-5.5 tw:mb-xs">
        {metrics.map((m) => (
          <Button
            className="tw:text-label tw:items-start tw:flex-col tw:gap-1.5 tw:min-w-0 tw:last:items-end tw:justify-start"
            appearance="plain"
            key={m.label}
            type="button"
            onClick={m.onClick}
          >
            <small className="tw:text-on-dashboard tw:text-label">
              {m.label}
            </small>
            <strong
              className={clsx(
                'tw:text-[clamp(var(--xl),2vw,--spacing(8))] tw:tracking-metric tw:wrap-anywhere',
                'tw:max-panel:text-metric',
              )}
            >
              {m.value}
            </strong>
            {m.hint && (
              <small className="tw:text-on-dashboard tw:text-caption">
                {m.hint}
              </small>
            )}
            {m.coverage && (
              <small className="tw:text-on-dashboard tw:text-label">
                {m.coverage}
              </small>
            )}
          </Button>
        ))}
      </div>
    </section>
  );
}

const plan = (
  <svg
    className={clsx(
      'tw:absolute tw:-top-3.75 tw:-right-md tw:pointer-events-none',
      'tw:w-[48%] tw:max-w-78.75 tw:max-h-[95%]',
      'tw:opacity-36',
      'tw:max-desktop:w-[49%] tw:max-desktop:top-2.5',
    )}
    aria-hidden
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 260 200"
    fill="none"
  >
    <g
      transform="rotate(-18 160 96)"
      stroke="var(--inverse)"
      strokeLinecap="square"
    >
      <g opacity=".17" strokeWidth="2">
        <path d="M43 12h196v147h-78v27H94v-27H43z" />
        <path d="M43 79h42m20 0h22V12m0 67h36m20 0h56M97 79v45m0 20v15m30-80v31h57m20 0h35m-78 0v49" />
        <path d="M47 16h76m8 0h104m0 4v55M47 83v72h46" />
      </g>
      <g opacity=".12" strokeWidth="1">
        <path d="M85 79V59a20 20 0 0 1 20 20m58 0V59a20 20 0 0 1 20 20m1 31V90a20 20 0 0 1 20 20M97 124h20a20 20 0 0 1-20 20" />
        <path d="M51 20h34v42H51zm0 10h34m-30-7h11v4H55zm14 0h12v4H69zM207 20h24v48h-24zm0 10h24M102 161h51m-51 5h51m-51 5h51m-51 5h51" />
        <path d="M32 12v147m-4-147h8m-8 67h8m-8 80h8M43 2h196m-196-4v8m84-8v8m112-8v8" />
      </g>
    </g>
  </svg>
);
