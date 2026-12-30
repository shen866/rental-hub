import { clsx } from 'clsx';
import { useLayoutEffect, useRef, useId, useEffectEvent } from 'react';
import { pad } from './dates';

/** 用户滚动时由滚轮定位，外部快捷时间和键盘选择也同步居中。 */
export function Wheel({
  label,
  count,
  value,
  min,
  max,
  onChange,
}: {
  count: number;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const step = () =>
    ref.current.firstElementChild.getBoundingClientRect().height;
  useLayoutEffect(() => {
    const wheel = ref.current;
    let height = step();
    wheel.scrollTop = value * height;
    const observer = new ResizeObserver(() => {
      const next = step();
      if (height === next) return;
      height = next;
      wheel.scrollTop = value * height;
    });
    observer.observe(wheel.firstElementChild);
    return () => observer.disconnect();
  }, [value]);
  const settle = useEffectEvent(() =>
    choose(Math.round(ref.current.scrollTop / step())),
  );
  useLayoutEffect(() => {
    const wheel = ref.current;
    let timer: number;
    function scroll() {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 120);
    }
    wheel.addEventListener('scroll', scroll);
    return () => {
      wheel.removeEventListener('scroll', scroll);
      window.clearTimeout(timer);
    };
  }, []);
  function choose(n: number) {
    const next = Math.min(max, Math.max(min, n));
    if (next === value) ref.current.scrollTop = next * step();
    else onChange(next);
  }
  return (
    <div
      ref={ref}
      role="listbox"
      aria-activedescendant={id + value}
      aria-label={label}
      className={clsx(
        'tw:h-[calc(5*var(--tick))] tw:py-[calc(2*var(--tick))]',
        'tw:overflow-y-auto tw:overscroll-contain tw:snap-y tw:snap-mandatory',
        'tw:[scrollbar-width:none] tw:rounded-button tw:touch-pan-y',
        clockWheelStyle,
      )}
      tabIndex={0}
      onKeyDown={(e) => {
        const keys: Record<string, number> = {
          ArrowDown: value + 1,
          ArrowUp: value - 1,
          Home: min,
          End: max,
          PageUp: value - 5,
          PageDown: value + 5,
        };
        if (Object.hasOwn(keys, e.key)) {
          e.preventDefault();
          choose(keys[e.key]);
        }
      }}
    >
      {Array.from({ length: count }, (_, n) => (
        <div
          className={clsx(
            'tw:h-[var(--tick)]',
            'tw:grid tw:place-items-center',
            'tw:snap-center tw:cursor-pointer tw:select-none',
            'tw:text-amount tw:tabular-nums tw:text-secondary',
            'tw:aria-selected:text-display tw:aria-selected:font-[650] tw:aria-selected:text-accent',
            'tw:aria-[disabled=false]:hover:text-accent',
            'tw:aria-disabled:opacity-32 tw:aria-disabled:cursor-default',
          )}
          key={n}
          role="option"
          id={id + n}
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
const clockWheelStyle = clsx(
  'tw:[&::-webkit-scrollbar]:hidden',
  'tw:focus-visible:outline-2 tw:focus-visible:outline-focus tw:focus-visible:-outline-offset-2',
  'tw:low:h-[calc(3_*_var(--tick))] tw:low:py-[var(--tick)]',
);
