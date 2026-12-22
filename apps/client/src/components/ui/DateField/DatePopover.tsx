import { useId, useRef, useState, type RefObject } from 'react';
import { AnchoredPanel } from '../AnchoredPanel/AnchoredPanel';
import { Button } from '../Button';
import { CalendarGrid } from './CalendarGrid';

import { segStyle, segmentButtonClasses } from '../Segments';
import { TimeField } from './TimeField';
import { flatButtonClasses } from '../controlStyles';
import { clamp, type Props } from './dates';
import { placeDate } from '../AnchoredPanel/panelPosition';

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
      <div className="tw:pb-md tw:divider-b tw:justify-between tw:group-[:modal]/date:min-h-15.25 tw:group-[:modal]/date:[box-sizing:border-box] tw:group-[:modal]/date:py-2.5 tw:group-[:modal]/date:px-0 tw:group-[:modal]/date:divider-b tw:flex tw:items-center tw:gap-1.5">
        <b
          id={heading}
          className="tw:text-subtitle tw:wrap-anywhere tw:max-narrow:text-body-size tw:group-[:modal]/date:text-section-title"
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
        <div className={'tw:mt-3.5 tw:mx-0 tw:mb-1.5 ' + segStyle}>
          {['date', 'time'].map((v, i) => (
            <button
              type="button"
              key={v}
              className={
                segmentButtonClasses +
                ' tw:gap-1.5 tw:text-body-size tw:max-narrow:text-label'
              }
              aria-pressed={mode === v}
              onClick={() => show(i ? 'time' : 'date')}
            >
              {i ? time : selected}
            </button>
          ))}
        </div>
      )}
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
      <div className="tw:divider-t tw:pt-2.5 tw:mt-2.5 tw:group-[:modal]/date:flex-none tw:group-[:modal]/date:bg-surface tw:group-[:modal]/date:divider-t tw:group-[:modal]/date:p-[var(--bar-y)_var(--panel-x)_var(--bar-bottom)] tw:group-[:modal]/date:mx-[calc(-1_*_var(--panel-x))] tw:group-[:modal]/date:sticky tw:group-[:modal]/date:bottom-0 tw:group-[:modal]/date:z-3 tw:group-[:modal]/date:mt-md tw:flex tw:items-center tw:gap-1.5 tw:max-narrow:gap-0.5">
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
      surfaceClassName={
        datePanelStyle +
        ' ' +
        'tw:group/date tw:fixed tw:[inset:auto] tw:m-0 tw:max-h-[calc(100dvh_-_var(--xl))] tw:max-w-[calc(100vw_-_var(--xl))] tw:[overscroll-behavior:contain] tw:py-0 tw:px-(--panel-x) tw:[scroll-padding-block:--spacing(15.5)_--spacing(19)]  tw:max-panel:w-full tw:max-panel:max-w-full tw:max-panel:rounded-t-sheet tw:max-panel:rounded-b-none'
      }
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
const datePanelStyle = [
  flatButtonClasses,
  'tw:text-text tw:bg-surface tw:w-[min(var(--date-panel-width),100%)] tw:border tw:border-solid tw:border-divider tw:rounded-dialog tw:shadow-date tw:text-body-size',
  'tw:panel:backdrop:bg-transparent',
].join(' ');
