import { clsx } from 'clsx';
import { useState, useRef, useId, type RefObject } from 'react';
import { AnchoredPanel } from '../AnchoredPanel/AnchoredPanel';
import { Button } from '../Button';
import { ChoiceList, type Option } from './ChoiceList';
import { flatButtonClasses } from '../controlStyles';
import { Icon } from '../Icon';
import { placeChoice } from '../AnchoredPanel/panelPosition';
/** 独立管理弹层开关，关闭即丢弃搜索和活动项。 */
export function SearchableListbox({
  label,
  options,
  value,
  onChange,
  compact,
  autoWidth,
  disabled,
  anchor,
  errorId,
  required,
}: {
  label: string;
  options: readonly Option[];
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
  autoWidth?: boolean;
  disabled?: boolean;
  anchor: RefObject<HTMLButtonElement | null>;
  errorId?: string;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const heading = useId();
  const active = useRef<HTMLButtonElement>(null);
  const selected = options.find((o) => o.value === value)?.label ?? '请选择';
  const close = () => setOpen(false);
  return (
    <>
      <button
        ref={anchor}
        aria-invalid={!!errorId}
        aria-describedby={errorId}
        aria-description={required ? '必填' : undefined}
        type="button"
        disabled={disabled || !options.length}
        className={clsx(
          'tw:flex tw:justify-between tw:group',
          'tw:min-w-0',
          'tw:rounded-control',
          'tw:text-left',
          'tw:aria-expanded:border-focus tw:aria-expanded:shadow-trigger',
          'tw:aria-[invalid=true]:border-error-fg',
          'tw:disabled:bg-track tw:disabled:text-disabled tw:disabled:opacity-65',
          compact
            ? clsx(
                'tw:w-auto tw:max-w-[40%] tw:min-h-10 tw:py-xs tw:pl-1.5 tw:pr-0.5',
                'tw:border-0 tw:bg-transparent',
                'tw:hover:bg-selected',
                'tw:text-accent tw:text-label tw:font-semibold',
                'tw:gap-xs',
              )
            : clsx(
                'tw:data-[empty=true]:text-placeholder tw:max-w-full',
                autoWidth ? 'tw:w-auto' : 'tw:w-full',
                'tw:min-h-hit tw:py-2.25 tw:px-md',
                'tw:border tw:border-solid tw:border-divider tw:bg-surface',
                'tw:text-text tw:text-control-size tw:font-normal',
                'tw:gap-sm',
              ),
        )}
        aria-label={label + '，' + selected}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-empty={!value}
        onClick={() => setOpen(true)}
      >
        <span className="tw:min-w-0 tw:overflow-hidden tw:text-ellipsis tw:whitespace-nowrap">
          {selected}
        </span>
        <Icon
          className={clsx(
            'tw:flex-none tw:transition-transform tw:duration-(--fast) tw:group-aria-expanded:rotate-180',
            compact || open ? 'tw:text-accent' : 'tw:text-secondary',
          )}
          name="Down"
          size={15}
        />
      </button>
      {open && (
        <AnchoredPanel
          labelledBy={heading}
          initialFocus={active}
          surfaceClassName={choicePanelStyle}
          anchor={anchor}
          position={placeChoice}
          label={label}
          onClose={close}
        >
          <div
            className={clsx(
              'tw:flex tw:items-center tw:justify-between tw:gap-sm tw:flex-none',
              'tw:min-h-15.25 tw:p-2.5 tw:mb-sm',
              'tw:border-b tw:border-divider',
            )}
          >
            <b id={heading} className="tw:text-section-title tw:wrap-anywhere">
              {label}
            </b>
            <Button
              className="tw:min-h-10 tw:[--round-size:--spacing(10)]"
              label="关闭"
              appearance="round"
              icon="Close"
              iconSize={18}
              onClick={close}
            />
          </div>
          <ChoiceList
            focusRef={active}
            options={options}
            label={label}
            value={value}
            onChange={(next) => {
              close();
              if (next !== value) onChange(next);
            }}
          />
        </AnchoredPanel>
      )}
    </>
  );
}
const choicePanelStyle = clsx(
  flatButtonClasses,
  'tw:fixed',
  'tw:inset-auto tw:border tw:border-solid tw:border-divider tw:rounded-popup tw:bg-surface',
  'tw:shadow-choice tw:overscroll-contain',
  'tw:m-0 tw:pt-0 tw:px-1.5 tw:pb-1.5 tw:max-w-[calc(100vw_-_var(--xl))] tw:w-75',
  'tw:text-text',
  'tw:open:flex tw:open:flex-col',
  'tw:panel:backdrop:bg-transparent',
  'tw:max-panel:rounded-t-sheet tw:max-panel:rounded-b-none tw:max-panel:m-0',
  'tw:max-panel:max-w-full',
  'tw:max-panel:p-[0_var(--md)_max(var(--md),env(safe-area-inset-bottom))]',
  'tw:motion-safe:max-panel:open:[animation:up_0.2s_ease-out]',
);
