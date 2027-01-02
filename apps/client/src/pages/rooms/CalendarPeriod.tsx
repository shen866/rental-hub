import { useEffect, useId, useRef, useState } from 'react';
import { Button, Icon, shiftDay } from '@rental-hub/ui';
import { calendarStart } from './Calendar';

const periods = [7, 14, 28, 180];

function title(days: number) {
  return days === 180 ? '全部' : '未来 ' + days + ' 天';
}

/** 工具栏保留月日，展开或朗读跨年范围时显示完整年份。 */
function dateRange(today: string, days: number, expanded = false) {
  const start = calendarStart(today, days);
  const end = shiftDay(start, days - 1);
  const includeYear = expanded && start.slice(0, 4) !== end.slice(0, 4);
  const format = (date: string) =>
    date.slice(includeYear ? 0 : 5).replaceAll('-', '/');
  return format(start) + ' – ' + format(end);
}

function place(panel: HTMLDivElement) {
  const trigger = panel.previousElementSibling.getBoundingClientRect();
  const margin = 12;
  const width = Math.min(310, window.innerWidth - 2 * margin);
  const center = trigger.left + trigger.width / 2;
  panel.style.width = width + 'px';
  panel.style.left =
    Math.max(
      margin,
      Math.min(window.innerWidth - width - margin, center - width / 2),
    ) + 'px';
  const height = panel.offsetHeight || 260;
  const below = trigger.bottom + 8;
  const above = trigger.top - height - 8;
  const limit = window.innerHeight - height - 8;
  panel.style.top =
    Math.max(8, below <= limit ? below : above >= 8 ? above : limit) + 'px';
}

/** 日期范围仅决定日历展示窗口，选择后关闭浮层并保留房间筛选。 */
export function CalendarPeriod({
  today,
  days,
  change,
}: {
  today: string;
  days: number;
  change: (days: number) => void;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const popup = panel.current;
    const update = () => place(popup);
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);
  return (
    <>
      <Button
        appearance="plain"
        popoverTarget={id}
        aria-label={
          '显示时段，' + title(days) + '，' + dateRange(today, days, true)
        }
        aria-expanded={open}
        onClick={() => place(panel.current)}
        className="tw:flex tw:w-full tw:min-w-0 tw:h-12 tw:min-h-12 tw:items-center tw:justify-center tw:gap-2 tw:px-2 tw:max-[446px]:gap-1.5 tw:max-[446px]:px-1 tw:max-toolbar:gap-1 tw:max-toolbar:px-0.5 tw:bg-surface tw:border tw:border-solid tw:border-divider tw:rounded-xl tw:text-accent tw:hover:border-accent tw:focus-visible:border-accent tw:aria-expanded:border-accent"
      >
        <Icon
          name="Calendar"
          size={18}
          className="tw:max-[446px]:hidden tw:shrink-0"
        />
        <span className="tw:grid tw:gap-0.5 tw:whitespace-nowrap tw:text-left tw:text-caption tw:max-toolbar:text-micro tw:leading-tight">
          <b className="tw:font-semibold">{title(days)}</b>
          <small className="tw:text-fine tw:max-toolbar:text-badge tw:text-secondary tw:tabular-nums tw:font-normal">
            {dateRange(today, days)}
          </small>
        </span>
        <Icon
          name="Down"
          size={12}
          className="tw:shrink-0 tw:max-[341px]:hidden"
        />
      </Button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="group"
        aria-label="显示时段"
        onToggle={(e) => setOpen(e.currentTarget.matches(':popover-open'))}
        className="tw:fixed tw:inset-auto tw:m-0 tw:p-2 tw:border-0 tw:rounded-popup tw:bg-surface tw:text-text tw:shadow-choice tw:max-h-[90dvh] tw:overflow-auto"
      >
        <div className="tw:flex tw:items-center tw:justify-between tw:px-2.5 tw:min-h-hit tw:text-label">
          <b>显示时段</b>
          <small className="tw:text-secondary tw:text-micro">
            今天 {Number(today.slice(5, 7))} 月 {Number(today.slice(-2))} 日
          </small>
        </div>
        {periods.map((n) => (
          <Button
            key={n}
            appearance="plain"
            aria-pressed={days === n}
            className="tw:flex tw:w-full tw:items-center tw:justify-between tw:gap-1.5 tw:px-2.5 tw:min-h-12.5 tw:rounded-control tw:text-label tw:aria-pressed:bg-selected tw:aria-pressed:text-accent tw:hover:bg-selected tw:hover:text-accent"
            onClick={() => {
              panel.current.hidePopover();
              change(n);
            }}
          >
            <span className="tw:font-medium">{title(n)}</span>
            <small className="tw:text-micro tw:text-secondary tw:tabular-nums">
              {dateRange(today, n, true)}
            </small>
            <span className="tw:w-3.5" aria-hidden>
              {days === n && <Icon name="Check" size={14} />}
            </span>
          </Button>
        ))}
      </div>
    </>
  );
}
