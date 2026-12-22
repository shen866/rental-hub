import { clsx } from 'clsx';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { Choice } from '../Choice/Choice';
import { Icon } from '../Icon';
import { clamp, iso, shiftDay } from './dates';
import styles from './CalendarGrid.module.css';
const offsets: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};
/** 月份浏览只移动光标，点击日期才更新草稿。 */
export function CalendarGrid({
  cursor,
  move,
  current,
  low,
  high,
  today,
  selected,
  choose,
}: {
  cursor: string;
  move: (v: string) => void;
  current: RefObject<HTMLButtonElement | null>;
  low: string;
  high: string;
  today: string;
  selected: string;
  choose: (v: string) => void;
}) {
  const focus = useRef(false);
  useLayoutEffect(() => {
    if (focus.current) {
      current.current?.focus({ preventScroll: true });
      focus.current = false;
    }
  }, [cursor]);
  const d = new Date(cursor),
    y = d.getUTCFullYear(),
    m = d.getUTCMonth();
  const first = iso(y, m, 1),
    start = shiftDay(first, -((new Date(first).getUTCDay() + 6) % 7));
  const yearMin = Number(low.slice(0, 4));
  /** 月份变短时将光标限制到月末。 */
  function jump(year: number, month: number) {
    move(
      clamp(
        iso(
          year,
          month,
          Math.min(
            d.getUTCDate(),
            new Date(iso(year, month + 1, 0)).getUTCDate(),
          ),
        ),
        low,
        high,
      ),
    );
  }
  return (
    <>
      <div
        className={clsx(
          'tw:my-1.5',
          dateControlsStyle,
          'tw:flex tw:items-center tw:gap-1.5',
        )}
      >
        <Choice
          compact
          label="年份"
          value={String(y)}
          onChange={(v) => jump(Number(v), m)}
          options={Array.from(
            { length: Number(high.slice(0, 4)) - yearMin + 1 },
            (_, i) => ({
              label: yearMin + i + ' 年',
              value: String(yearMin + i),
            }),
          )}
        />
        <Choice
          compact
          label="月份"
          value={String(m)}
          onChange={(v) => jump(y, Number(v))}
          options={Array.from({ length: 12 }, (_, i) => ({
            label: i + 1 + ' 月',
            value: String(i),
            disabled: iso(y, i + 1, 0) < low || iso(y, i, 1) > high,
          }))}
        />
        <button
          className={clsx(monthButtonClasses, 'tw:ml-auto')}
          type="button"
          data-date-action="prev"
          aria-label="上月"
          disabled={first <= low}
          onClick={() => jump(y, m - 1)}
        >
          <Icon name="Left" size={16} />
        </button>
        <button
          className={monthButtonClasses}
          type="button"
          aria-label="下月"
          disabled={iso(y, m + 1, 1) > high}
          onClick={() => jump(y, m + 1)}
        >
          <Icon name="Right" size={16} />
        </button>
      </div>
      <div
        className={clsx(
          'tw:grid tw:grid-cols-7 tw:gap-0.5',
          'tw:text-center tw:text-caption tw:text-secondary',
          'tw:pt-xs tw:pb-1.5',
        )}
      >
        {[...'一二三四五六日'].map((v) => (
          <span key={v}>{v}</span>
        ))}
      </div>
      <div
        className="tw:grid tw:grid-cols-7 tw:gap-0.5 tw:text-center"
        onKeyDown={(e) => {
          if (offsets[e.key]) {
            e.preventDefault();
            const next = clamp(shiftDay(cursor, offsets[e.key]), low, high);
            focus.current = next !== cursor;
            move(next);
          }
        }}
      >
        {Array.from({ length: 42 }, (_, i) => {
          const day = shiftDay(start, i);
          return (
            <button
              type="button"
              key={day}
              data-outside={day.slice(0, 7) !== first.slice(0, 7) || undefined}
              ref={cursor === day ? current : undefined}
              tabIndex={cursor === day ? 0 : -1}
              aria-label={day}
              aria-current={today === day ? 'date' : undefined}
              aria-pressed={selected === day}
              className={clsx(
                styles.day,
                'tw:min-h-10 tw:w-[min(--spacing(10),100%)]',
                'tw:rounded-full',
                'tw:justify-self-center tw:relative',
                'tw:text-body-size tw:font-medium',
                'tw:data-outside:text-secondary tw:data-outside:font-normal',
                'tw:disabled:text-disabled tw:disabled:opacity-36',
                'tw:aria-[current=date]:not-aria-pressed:text-accent tw:aria-[current=date]:font-bold',
                'tw:aria-pressed:bg-brand tw:aria-pressed:text-inverse tw:aria-pressed:font-semibold',
                'tw:focus-visible:outline-offset-0',
                'tw:enabled:not-aria-pressed:hover:bg-selected',
                'tw:enabled:not-aria-pressed:hover:text-accent',
                'tw:enabled:not-aria-pressed:hover:opacity-100',
                'tw:max-panel:min-h-9.5',
                'tw:max-narrow:min-h-8.5',
              )}
              disabled={day < low || day > high}
              onClick={() => choose(day)}
            >
              {Number(day.slice(-2))}
            </button>
          );
        })}
      </div>
    </>
  );
}
const dateControlsStyle = 'tw:max-narrow:gap-0.5';

const monthButtonClasses = clsx(
  'tw:text-accent',
  'tw:w-9.5',
  'tw:enabled:hover:bg-selected tw:enabled:hover:text-accent tw:enabled:hover:opacity-100',
);
