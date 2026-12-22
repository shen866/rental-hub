import { clamp, pad } from './dates';
import { Wheel } from './Wheel';

/** 按日期边界限制小时和分钟，快捷时间由用例提供。 */
export function TimeField({
  time,
  min,
  max,
  onChange,
  presets,
}: {
  time: string;
  min: string;
  max: string;
  presets?: readonly string[];
  onChange: (t: string) => void;
}) {
  const [h, m] = time.split(':').map(Number);
  const lower = Number(min.slice(0, 2)),
    upper = Number(max.slice(0, 2));
  return (
    <div className="tw:pt-3.5 tw:pb-1.5">
      <div className="tw:grid tw:grid-cols-2 tw:text-center tw:text-secondary tw:text-caption tw:mb-1.5">
        <span>小时</span>
        <span>分钟</span>
      </div>
      <div
        className={
          'tw:grid tw:grid-cols-2 tw:relative tw:[--tick:var(--hit)] tw:isolate ' +
          clockWheelsStyle
        }
      >
        <Wheel
          label="小时"
          count={24}
          min={lower}
          max={upper}
          value={h}
          onChange={(n) => onChange(clamp(pad(n) + ':' + pad(m), min, max))}
        />
        <Wheel
          label="分钟"
          count={60}
          min={h === lower ? Number(min.slice(3)) : 0}
          max={h === upper ? Number(max.slice(3)) : 59}
          value={m}
          onChange={(n) => onChange(pad(h) + ':' + pad(n))}
        />
      </div>
      {!!presets?.length && (
        <div className="tw:flex tw:gap-1.5 tw:mt-3.5">
          {presets.map((t) => (
            <button
              className="tw:flex-1 tw:min-h-9.5 tw:py-0 tw:px-xs tw:text-secondary tw:bg-page tw:text-label tw:aria-pressed:bg-selected tw:aria-pressed:text-accent"
              type="button"
              key={t}
              disabled={t < min || t > max}
              aria-pressed={time === t}
              onClick={() => onChange(t)}
            >
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
const clockWheelsStyle = [
  "tw:before:absolute tw:before:top-[50%] tw:before:[transform:translateY(-50%)] tw:before:pointer-events-none tw:before:[content:''] tw:before:h-[var(--tick)] tw:before:bg-selected tw:before:rounded-xl tw:before:w-full tw:before:z-[-1]",
  "tw:after:absolute tw:after:top-[50%] tw:after:[transform:translateY(-50%)] tw:after:pointer-events-none tw:after:[content:'∶'] tw:after:left-[calc(50%_-_var(--xs))] tw:after:text-accent tw:after:text-display tw:after:font-semibold",
].join(' ');
