import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Icon } from './Icon';
import { Choice, Modal } from './Overlay';
import { Button } from './Controls';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
const clamp = (v: string, min: string, max: string) =>
  v < min ? min : v > max ? max : v;
export function shiftDay(date: string, days: number) {
  const d = new Date(date + 'T00:00:00Z');
  return iso(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days);
}
/** 用户滚动时由滚轮定位，外部快捷时间和键盘选择也同步居中。 */
function Wheel({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const tick = 44;
  useLayoutEffect(() => {
    ref.current.scrollTop = value * tick;
  }, [value]);
  function choose(n: number) {
    const next = Math.min(max, Math.max(min, n));
    if (next === value) ref.current.scrollTop = next * tick;
    else onChange(next);
  }
  return (
    <div
      ref={ref}
      role="listbox"
      aria-label={label}
      className="clockWheel"
      tabIndex={0}
      onKeyDown={(e) => {
        if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault();
          choose(value + (e.key === 'ArrowDown' ? 1 : -1));
        }
      }}
      onScrollEnd={(e) => choose(Math.round(e.currentTarget.scrollTop / tick))}
    >
      {Array.from({ length: label === '小时' ? 24 : 60 }, (_, n) => (
        <div
          key={n}
          role="option"
          aria-selected={value === n}
          aria-disabled={n < min || n > max}
          onClick={() => {
            if (n >= min && n <= max) choose(n);
          }}
        >
          {pad(n)}
        </div>
      ))}
    </div>
  );
}
/** 日期变动后，按当前日的上下界限制小时和分钟。 */
export function TimeField({
  time,
  min,
  max,
  set,
}: {
  time: string;
  min: string;
  max: string;
  set: (t: string) => void;
}) {
  const [h, m] = time.split(':').map(Number);
  const lower = Number(min.slice(0, 2)),
    upper = Number(max.slice(0, 2));
  return (
    <div className="clockBody">
      <div className="clockLabels">
        <span>小时</span>
        <span>分钟</span>
      </div>
      <div className="clockWheels">
        <Wheel
          label="小时"
          min={lower}
          max={upper}
          value={h}
          onChange={(n) => set(clamp(pad(n) + ':' + pad(m), min, max))}
        />
        <Wheel
          label="分钟"
          min={h === lower ? Number(min.slice(3)) : 0}
          max={h === upper ? Number(max.slice(3)) : 59}
          value={m}
          onChange={(n) => set(pad(h) + ':' + pad(n))}
        />
      </div>
      <div className="clockPresets">
        {['09:00', '10:30', '14:00', '16:30'].map((t) => (
          <button
            type="button"
            key={t}
            disabled={t < min || t > max}
            aria-pressed={time === t}
            onClick={() => set(t)}
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}
type Props = {
  name?: string;
  disabled?: boolean;
  label: string;
  value: string;
  today: string;
  min?: string;
  max?: string;
  withTime?: boolean;
  onChange: (value: string) => void;
};
const offsets: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};
/** 仅完成操作写回本地日期或日期时间，月份浏览与选择相互独立。 */
function DatePanel({
  label,
  value,
  today,
  min = '1900-01-01',
  max = '2199-12-31',
  withTime,
  onChange,
  initial,
  anchor,
  close,
}: Props & {
  initial: string;
  anchor: RefObject<HTMLButtonElement | null>;
  close: () => void;
}) {
  const low = min.slice(0, 10),
    high = max.slice(0, 10);
  const [mode, show] = useState(initial);
  const [selected, select] = useState(() =>
    clamp(value.slice(0, 10) || today, low, high),
  );
  const [draft, setTime] = useState(value.slice(11, 16) || '09:00');
  const [cursor, move] = useState(selected);
  const focus = useRef(false);
  const current = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (focus.current) {
      current.current?.focus({ preventScroll: true });
      focus.current = false;
    }
  }, [cursor]);
  const lower =
    selected === low && min.includes('T') ? min.slice(11, 16) : '00:00';
  const upper =
    selected === high && max.includes('T') ? max.slice(11, 16) : '23:59';
  const time = clamp(draft, lower, upper);
  const d = new Date(cursor),
    y = d.getUTCFullYear(),
    m = d.getUTCMonth();
  const first = iso(y, m, 1),
    start = shiftDay(first, -((new Date(first).getUTCDay() + 6) % 7));
  const yearMin = Number(low.slice(0, 4));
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
  function choose(day: string) {
    select(day);
    move(day);
  }
  return (
    <Modal
      kind={mode === 'time' ? 'datePanel clockMode' : 'datePanel'}
      label={label}
      anchor={anchor}
      onClose={close}
    >
      <div className="dateHead">
        <b>{label}</b>
        <small aria-live="polite">
          {selected} · 周{'日一二三四五六'[new Date(selected).getUTCDay()]}
        </small>
      </div>
      {withTime && (
        <div className="seg timeTabs">
          {['date', 'time'].map((v, i) => (
            <button
              type="button"
              key={v}
              className={mode === v ? 'sel' : ''}
              aria-pressed={mode === v}
              onClick={() => show(v)}
            >
              {i ? time : selected}
            </button>
          ))}
        </div>
      )}
      {mode === 'time' ? (
        <TimeField time={time} min={lower} max={upper} set={setTime} />
      ) : (
        <>
          <div className="dateControls">
            <Choice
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
              type="button"
              data-date-action="prev"
              aria-label="上月"
              disabled={first <= low}
              onClick={() => jump(y, m - 1)}
            >
              <Icon name="Left" size={16} />
            </button>
            <button
              type="button"
              aria-label="下月"
              disabled={iso(y, m + 1, 1) > high}
              onClick={() => jump(y, m + 1)}
            >
              <Icon name="Right" size={16} />
            </button>
          </div>
          <div className="dateWeek">
            {[...'一二三四五六日'].map((v) => (
              <span key={v}>{v}</span>
            ))}
          </div>
          <div
            className="dateGrid"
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
                  ref={cursor === day ? current : undefined}
                  tabIndex={cursor === day ? 0 : -1}
                  aria-label={day}
                  aria-current={today === day ? 'date' : undefined}
                  aria-pressed={selected === day}
                  className={
                    day.slice(0, 7) !== first.slice(0, 7) ? 'outside' : ''
                  }
                  disabled={day < low || day > high}
                  onClick={() => choose(day)}
                >
                  {Number(day.slice(-2))}
                </button>
              );
            })}
          </div>
        </>
      )}
      <div className="dateFoot">
        {mode === 'date' && (
          <Button
            variant="link"
            disabled={today < low || today > high}
            onClick={() => choose(today)}
          >
            今天
          </Button>
        )}
        <button type="button" className="cancelDate" onClick={close}>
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
    </Modal>
  );
}
/** 时间精度为分钟，调用方传入经营日，不依赖设备时区。 */
export function DateField(props: Props) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [mode, show] = useState('');
  const { name, label, value, withTime } = props;
  return (
    <div
      className="scheduleField"
      role="group"
      aria-label={name ? label : undefined}
    >
      {name && <span>{label}</span>}
      <div className="scheduleInputs">
        {name && <input type="hidden" name={name} value={value} />}
        {(withTime ? ['date', 'time'] : ['date']).map((v, i) => (
          <button
            type="button"
            key={v}
            aria-haspopup="dialog"
            aria-label={label + (i ? '时间' : '日期')}
            disabled={props.disabled}
            data-schedule-part={v}
            onClick={(e) => {
              anchor.current = e.currentTarget;
              show(v);
            }}
          >
            <span>{value.split('T')[i] || (i ? '选择时间' : '选择日期')}</span>
            <Icon name={i ? 'ClockCircle' : 'Calendar'} size={18} />
          </button>
        ))}
      </div>
      {mode && (
        <DatePanel
          {...props}
          initial={mode}
          anchor={anchor}
          close={() => show('')}
        />
      )}
    </div>
  );
}
