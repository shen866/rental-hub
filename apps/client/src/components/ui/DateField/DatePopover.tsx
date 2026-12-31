import { clsx } from 'clsx';
import { useId, useRef, useState, type RefObject } from 'react';
import { AnchoredPanel } from '../AnchoredPanel/AnchoredPanel';
import { Button } from '../Button';
import { CalendarGrid } from './CalendarGrid';
import { segStyle, segmentButtonClasses } from '../Segments';
import { TimeField } from './TimeField';
import { flatButtonClasses } from '../controlStyles';
import { clamp, type Props } from './dates';
import { placeDate } from '../AnchoredPanel/panelPosition';
import styles from './DatePopover.module.css';

/** 打开时创建草稿，仅完成操作回传已限制到有效区间的日期时间。 */
export function DatePopover({
  label,
  value,
  today,
  min = '1900-01-01',
  max = '2199-12-31',
  withTime,
  presets,
  onChange,
  initial,
  anchor,
  close,
}: Props & {
  initial: 'date' | 'time';
  anchor: RefObject<HTMLButtonElement | null>;
  close: () => void;
}) {
  const heading = useId();
  const low = min.slice(0, 10),
    high = max.slice(0, 10);
  const [mode, show] = useState(initial);
  const [selected, select] = useState(() =>
    clamp(value.slice(0, 10) || today, low, high),
  );
  const [draft, setTime] = useState(value.slice(11, 16) || '09:00');
  const [cursor, move] = useState(selected);

  const current = useRef<HTMLButtonElement>(null);
  const lower =
    selected === low && min.includes('T') ? min.slice(11, 16) : '00:00';
  const upper =
    selected === high && max.includes('T') ? max.slice(11, 16) : '23:59';
  const time = clamp(draft, lower, upper);
  function choose(day: string) {
    select(day);
    move(day);
  }
  const content = (
    <>
      <div
        className={clsx(
          styles.header,
          'tw:flex tw:items-center tw:justify-between tw:gap-1.5',
          'tw:pb-md tw:divider-b',
        )}
      >
        <b
          id={heading}
          className={clsx(
            'tw:text-subtitle tw:wrap-anywhere',
            'tw:max-narrow:text-body-size',
            styles.title,
          )}
        >
          {label}
        </b>
        <small
          className="tw:whitespace-nowrap tw:text-accent"
          aria-live="polite"
        >
          {selected} ·{' '}
          {withTime
            ? time
            : '周' + '日一二三四五六'[new Date(selected).getUTCDay()]}
        </small>
      </div>
      {withTime && (
        <div className={clsx('tw:mt-3.5 tw:mx-0 tw:mb-1.5', segStyle)}>
          {['date', 'time'].map((v, i) => (
            <button
              type="button"
              key={v}
              className={clsx(
                segmentButtonClasses,
                'tw:gap-1.5 tw:text-body-size tw:max-narrow:text-label',
              )}
              aria-pressed={mode === v}
              onClick={() => show(i ? 'time' : 'date')}
            >
              {i ? time : selected}
            </button>
          ))}
        </div>
      )}
      <div className="tw:grow">
        {mode === 'time' ? (
          <TimeField
            time={time}
            min={lower}
            max={upper}
            onChange={setTime}
            presets={presets}
          />
        ) : (
          <CalendarGrid
            {...{ cursor, move, current, low, high, today, selected, choose }}
          />
        )}
      </div>
      <div
        className={clsx(
          'tw:divider-t',
          'tw:pt-2.5 tw:mt-2.5',
          styles.footer,
          'tw:flex tw:items-center tw:gap-1.5',
          'tw:max-narrow:gap-0.5',
        )}
      >
        {mode === 'date' && (
          <Button
            className="tw:py-0 tw:px-1.25"
            appearance="link"
            disabled={today < low || today > high}
            onClick={() => choose(today)}
          >
            今天
          </Button>
        )}
        <button
          type="button"
          className="tw:ml-auto tw:text-secondary tw:py-0 tw:px-sm"
          onClick={close}
        >
          取消
        </button>
        <Button
          onClick={() => {
            onChange(selected + (withTime ? 'T' + time : ''));
            close();
          }}
        >
          完成
        </Button>
      </div>
    </>
  );
  return (
    <AnchoredPanel
      labelledBy={heading}
      surfaceClassName={clsx(
        datePanelStyle,
        styles.panel,
        'tw:inset-auto tw:overscroll-contain',
        'tw:[scroll-padding-block:--spacing(15.5)_--spacing(19)]',
        'tw:fixed',
        'tw:m-0 tw:max-h-[calc(100dvh_-_var(--xl))] tw:max-w-[calc(100vw_-_var(--xl))] tw:py-0',
        'tw:px-(--panel-x)',
        'tw:max-panel:w-full tw:max-panel:max-w-full tw:max-panel:rounded-t-sheet',
        'tw:max-panel:rounded-b-none',
      )}
      label={label}
      anchor={anchor}
      initialFocus={
        initial === 'time'
          ? (dialog) => dialog.querySelector<HTMLElement>('[role=listbox]')
          : current
      }
      position={placeDate}
      onClose={close}
    >
      {content}
    </AnchoredPanel>
  );
}
const datePanelStyle = clsx(
  flatButtonClasses,
  'tw:text-text tw:text-body-size',
  'tw:bg-surface tw:border tw:border-solid tw:border-divider tw:rounded-dialog tw:shadow-date',
  'tw:w-[min(var(--date-panel-width),100%)]',
  'tw:panel:backdrop:bg-transparent',
);
