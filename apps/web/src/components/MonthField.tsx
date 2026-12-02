import { CalendarOutline } from 'antd-mobile-icons';
import { Button, DatePickerView, Popover, Popup } from 'antd-mobile';
import dayjs from 'dayjs';
import { useState } from 'react';
import type { ReactNode } from 'react';
import useDesktopLayout from '../hooks/useDesktopLayout';
import usePopoverFocus from '../hooks/usePopoverFocus';
import fieldStyles from '../styles/fields.module.css';
import popupStyles from '../styles/popup.module.css';
import pickerControlStyles from './picker.module.css';
import monthFieldStyles from './MonthField.module.css';

/** 月份选择控件，值使用月份格式 YYYY-MM。 */
export default function MonthField({
  value,
  onChange,
  help,
}: {
  help?: ReactNode;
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
    <Button
      size="small"
      aria-expanded={visible}
      aria-label={`选择月份，当前 ${value}`}
      onClick={desktop ? undefined : () => changeVisibility(true)}
      aria-haspopup="dialog"
    >
      <span className={fieldStyles.fieldTriggerContent}>
        <span className={fieldStyles.fieldTriggerValue}>{value}</span>
        <CalendarOutline aria-hidden="true" />
      </span>
    </Button>
  );

  if (desktop)
    return (
      <Popover
        trigger="click"
        placement="bottom-start"
        visible={visible}
        onVisibleChange={changeVisibility}
        destroyOnHide
        className={pickerControlStyles.popover}
        content={
          <div
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-label="选择月份"
            className={pickerControlStyles.panel}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                changeVisibility(false);
              }
            }}
          >
            <div className={monthFieldStyles.monthPickerPanel}>
              <div className={monthFieldStyles.monthPickerHeading}>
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
              <div className={monthFieldStyles.monthGrid}>
                {Array.from({ length: 12 }, (_, month) => {
                  const date = new Date(year, month, 1);
                  const selected = dayjs(date).format('YYYY-MM') === value;
                  return (
                    <Button
                      key={month}
                      size="small"
                      fill={selected ? 'solid' : 'none'}
                      color={selected ? 'primary' : 'default'}
                      aria-pressed={selected}
                      disabled={
                        dayjs(date).isBefore(earliest) ||
                        dayjs(date).isAfter(latest)
                      }
                      onClick={() => confirm(date)}
                    >
                      {month + 1} 月
                    </Button>
                  );
                })}
              </div>
              {help}
            </div>
          </div>
        }
      >
        <span
          ref={anchor}
          className={`${pickerControlStyles.trigger} ${pickerControlStyles.compact}`}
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
        bodyClassName={popupStyles.bottomSheetBody}
        destroyOnClose
      >
        <div
          className={`${popupStyles.formPopup} ${monthFieldStyles.monthPickerPanel}`}
        >
          <div className={monthFieldStyles.monthPickerHeading}>
            <Button size="small" fill="none" onClick={() => setVisible(false)}>
              取消
            </Button>
            <strong>{help ? '选择统计月份' : '选择月份'}</strong>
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
          {help}
        </div>
      </Popup>
    </>
  );
}
