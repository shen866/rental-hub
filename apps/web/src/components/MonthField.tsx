import { Button, DatePickerView, Popup } from 'antd-mobile';
import dayjs from 'dayjs';
import { useState } from 'react';
import type { ReactNode } from 'react';
import popupStyles from '../styles/popup.module.css';
import useDesktopLayout from '../hooks/useDesktopLayout';
import FieldPopover from './FieldPopover';
import FieldTrigger from './FieldTrigger';
import monthFieldStyles from './MonthField.module.css';

/** 月份选择控件，值使用月份格式 YYYY-MM。 */
export default function MonthField({
  value,
  onChange,
  help,
  variant,
}: {
  help?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  variant?: 'inverse';
}) {
  const desktop = useDesktopLayout();
  const [visible, setVisible] = useState(false);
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
    <FieldTrigger
      calendar
      className={`${monthFieldStyles.monthField}${variant === 'inverse' ? ` ${monthFieldStyles.inverse}` : ''}`}
      aria-expanded={visible}
      aria-label={`选择月份，当前 ${value}`}
      onClick={desktop ? undefined : () => changeVisibility(true)}
    >
      {value}
    </FieldTrigger>
  );

  if (desktop)
    return (
      <FieldPopover
        trigger={trigger}
        label="选择月份"
        visible={visible}
        onVisibleChange={changeVisibility}
        compact
      >
        <div className={monthFieldStyles.monthPickerPanel}>
          <div className={monthFieldStyles.monthPickerHeading}>
            <Button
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
      </FieldPopover>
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
            <Button fill="none" onClick={() => setVisible(false)}>
              取消
            </Button>
            <strong>{help ? '选择统计月份' : '选择月份'}</strong>
            <Button fill="none" color="primary" onClick={() => confirm(draft)}>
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
