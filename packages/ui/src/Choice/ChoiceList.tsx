import { clsx } from 'clsx';
import { useRef, useState, type RefObject, type KeyboardEvent } from 'react';
import { SearchField } from '../SearchField';
import { Empty } from '../Empty';
import { Icon } from '../Icon';

export type Option = { value: string; label: string; disabled?: boolean };
/**
 * 单选列表。在已有面板里直接列出选项。
 * 由上层容器控制开关，选中后通过 onChange 回传值。
 * 面板与内嵌列表共用选中标识、不可用状态和空结果。
 *
 * @example
 * ```tsx
 * <ChoiceList options={options} value={value} label={label} onChange={onChange} />
 * ```
 */
export function ChoiceList({
  options,
  focusRef,
  value,
  label,
  onChange,
}: {
  focusRef?: RefObject<HTMLButtonElement | null>;
  options: readonly Option[];
  value: string;
  label: string;
  onChange: (value: string) => void;
}) {
  const [query, search] = useState('');
  const [cursor, move] = useState(value);
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const visible = options.filter((o) =>
    o.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const enabled = visible.filter((o) => !o.disabled);
  const active = enabled.find((o) => o.value === cursor) ?? enabled[0];
  /** 搜索框保留文本编辑键，方向键进入可选项。 */
  function navigate(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    const input = e.target instanceof HTMLInputElement;
    if (input && e.key === 'Enter') {
      e.preventDefault();
      if (enabled.length) onChange(enabled[0].value);
      return;
    }
    if (!active) return;
    const index = enabled.indexOf(active);
    const last = enabled.length - 1;
    const positions: Record<string, number> = {
      ArrowDown: input ? 0 : Math.min(last, index + 1),
      ArrowUp: input ? last : Math.max(0, index - 1),
      Home: 0,
      End: last,
    };
    if (
      !Object.hasOwn(positions, e.key) ||
      (input && !e.key.startsWith('Arrow'))
    )
      return;
    e.preventDefault();
    refs.current.get(enabled[positions[e.key]].value)?.focus();
  }
  return (
    <div className="tw:flex tw:flex-col tw:min-h-0" onKeyDown={navigate}>
      {options.length > 10 && (
        <SearchField
          className="tw:mt-0 tw:mx-xs tw:mb-sm tw:w-[calc(100%_-_var(--sm))] tw:bg-page tw:flex-none"
          aria-label={'搜索' + label}
          placeholder="搜索"
          value={query}
          onChange={(v) => {
            search(v);
            move('');
          }}
        />
      )}
      <div
        role="listbox"
        aria-label={label}
        className="tw:overflow-y-auto tw:overscroll-contain tw:scroll-p-xs tw:min-h-0"
      >
        {visible.map((o) => (
          <button
            type="button"
            role="option"
            tabIndex={o === active ? 0 : -1}
            onFocus={() => move(o.value)}
            ref={(node) => {
              if (node) refs.current.set(o.value, node);
              else refs.current.delete(o.value);
              if (focusRef && active === o) focusRef.current = node;
            }}
            key={o.value}
            className={clsx(
              'tw:group tw:flex tw:justify-between',
              'tw:max-panel:min-h-12.25 tw:max-panel:text-control-size',
              'tw:w-full tw:py-2.5 tw:px-md tw:min-h-hit',
              'tw:text-left tw:wrap-anywhere tw:font-normal tw:leading-[1.45]',
              choiceItemStyle,
            )}
            aria-selected={value === o.value}
            disabled={o.disabled}
            onClick={() => {
              onChange(o.value);
            }}
          >
            <span className="tw:group-disabled:opacity-60">{o.label}</span>
            {o.disabled ? (
              <small className="tw:text-micro tw:whitespace-nowrap">
                不可选
              </small>
            ) : (
              value === o.value && (
                <Icon className="tw:flex-none" name="Check" size={19} />
              )
            )}
          </button>
        ))}
        {!visible.length && <Empty>没有匹配的选项</Empty>}
      </div>
    </div>
  );
}
const choiceItemStyle = clsx(
  'tw:aria-selected:text-accent tw:aria-selected:bg-selected tw:aria-selected:font-semibold',
  'tw:disabled:opacity-100 tw:disabled:text-disabled tw:disabled:[background:none]',
  'tw:focus-visible:-outline-offset-3',
);
