import { CalendarOutline, DownOutline } from 'antd-mobile-icons';
import { Button, DatePickerView, Popover, Popup } from 'antd-mobile';
import dayjs from 'dayjs';
import { useState } from 'react';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import usePopoverFocus from '../../hooks/usePopoverFocus';

/** 月份选择控件，值使用月份格式 YYYY-MM。 */
export default function MonthField({
  value,
  onChange,
  appearance = 'field',
}: {
  appearance?: 'field' | 'borderless';
  value: string;
  onChange: (value: string) => void;
}) {
  const desktop = useDesktopLayout();
  const [visible, setVisible] = useState(false);
  const { panel, anchor } = usePopoverFocus(visible && desktop);
  const [draft, setDraft] = useState(dayjs(value).toDate());
  const earliest = dayjs().subtract(10, 'year').startOf('month');
  const latest = dayjs().add(10, 'year').startOf('month');
  const year = draft.getFullYear();

  function changeVisibility(next: boolean) {
    if (next) setDraft(dayjs(value).toDate());
    setVisible(next);
  }
  function confirm(date: Date) {
    onChange(dayjs(date).format('YYYY-MM'));
    setVisible(false);
  }

  const trigger = (
    <button
      type="button"
      className={
        appearance === 'borderless'
          ? 'inline-flex items-center gap-2 py-0 px-3 text-inherit bg-transparent border-none [font-family:inherit] text-ui-secondary font-semibold cursor-pointer [&_svg:first-child]:text-[17px] [&_svg:last-child]:text-[11px] [&[aria-expanded=true]]:opacity-80 active:opacity-80 focus-visible:[outline:2px_solid_currentColor] focus-visible:[outline-offset:3px]'
          : 'field-trigger'
      }
      aria-expanded={visible}
      aria-label={`选择月份，当前 ${value}`}
      onClick={desktop ? undefined : () => changeVisibility(true)}
      aria-haspopup="dialog"
    >
      {appearance === 'borderless' ? (
        <>
          <CalendarOutline aria-hidden="true" />
          <span>{dayjs(value).format('YYYY年M月')}</span>
          <DownOutline aria-hidden="true" />
        </>
      ) : (
        <>
          <span className="overflow-hidden whitespace-nowrap text-ellipsis">
            {value}
          </span>
          <CalendarOutline aria-hidden="true" />
        </>
      )}
    </button>
  );

  if (desktop)
    return (
      <Popover
        trigger="click"
        placement="bottom-start"
        visible={visible}
        onVisibleChange={changeVisibility}
        destroyOnHide
        className="[&&]:[--background:var(--surface)] [&&]:[--content-padding:0]"
        content={
          <div
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-label="选择月份"
            className="w-[min(360px,calc(100vw_-_32px))] max-h-[min(50dvh,440px)] overflow-y-auto overscroll-contain [outline:none]"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                changeVisibility(false);
              }
            }}
          >
            <div className="[padding:var(--space-8)_var(--space-16)_calc(var(--space-16)_+_env(safe-area-inset-bottom,0px))]">
              <div className="flex items-center justify-between [&_h2]:text-ui-title">
                <Button
                  size="small"
                  fill="none"
                  disabled={year <= earliest.year()}
                  onClick={() =>
                    setDraft(dayjs(draft).subtract(1, 'year').toDate())
                  }
                >
                  上一年
                </Button>
                <strong aria-live="polite">{year} 年</strong>
                <Button
                  size="small"
                  fill="none"
                  disabled={year >= latest.year()}
                  onClick={() => setDraft(dayjs(draft).add(1, 'year').toDate())}
                >
                  下一年
                </Button>
              </div>
              <div className="grid grid-cols-[repeat(4,1fr)] gap-1">
                {Array.from({ length: 12 }, (_, month) => {
                  const date = new Date(year, month, 1);
                  const selected = dayjs(date).format('YYYY-MM') === value;
                  return (
                    <button
                      type="button"
                      key={month}
                      className="min-h-11 border-0 rounded-field bg-transparent text-ink [font:inherit] cursor-pointer
                        [&[aria-pressed=true]]:bg-primary [&[aria-pressed=true]]:[color:var(--adm-color-white)]
                        disabled:opacity-40 disabled:cursor-not-allowed"
                      aria-pressed={selected}
                      disabled={
                        dayjs(date).isBefore(earliest) ||
                        dayjs(date).isAfter(latest)
                      }
                      onClick={() => confirm(date)}
                    >
                      {month + 1} 月
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        }
      >
        <span
          ref={anchor}
          className="inline-grid min-w-0 max-w-full me-[var(--field-trigger-text-margin-inline-end,0)]"
        >
          {trigger}
        </span>
      </Popover>
    );

  return (
    <>
      {trigger}
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        bodyClassName="bottom-sheet"
        destroyOnClose
      >
        <div
          className="[--form-popup-gutter:var(--space-16)] max-h-[inherit]
          [padding:0_var(--form-popup-gutter)_calc(var(--space-24)_+_env(safe-area-inset-bottom,0px))]
          overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]
          [.scope-popup-bottom-sheet-body-list_&]:h-full
          [padding:var(--space-8)_var(--space-16)_calc(var(--space-16)_+_env(safe-area-inset-bottom,0px))]"
        >
          <div className="flex items-center justify-between [&_h2]:text-ui-title">
            <Button size="small" fill="none" onClick={() => setVisible(false)}>
              取消
            </Button>
            <h2>选择月份</h2>
            <Button
              size="small"
              fill="none"
              color="primary"
              onClick={() => confirm(draft)}
            >
              确定
            </Button>
          </div>
          <DatePickerView precision="month" value={draft} onChange={setDraft} />
        </div>
      </Popup>
    </>
  );
}
