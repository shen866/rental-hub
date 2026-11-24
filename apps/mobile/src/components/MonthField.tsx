import { wheelPickerStyle } from './FieldControls';
import { Button, DatePicker, DatePickerView, Popup } from 'antd-mobile';
import dayjs from 'dayjs';
import { useState } from 'react';
import type { ReactNode } from 'react';
import popupStyles from '../styles/popup.module.css';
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
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState(dayjs(value).toDate());
  return (
    <>
      <FieldTrigger
        calendar
        className={`${monthFieldStyles.monthField}${variant === 'inverse' ? ` ${monthFieldStyles.inverse}` : ''}`}
        aria-expanded={visible}
        aria-label={`选择月份，当前 ${value}`}
        onClick={() => {
          setDraft(dayjs(value).toDate());
          setVisible(true);
        }}
      >
        {value}
      </FieldTrigger>
      {help ? (
        <Popup
          visible={visible}
          onMaskClick={() => setVisible(false)}
          bodyClassName={popupStyles.bottomSheetBody}
        >
          <div
            className={`${popupStyles.formPopup} ${monthFieldStyles.monthPickerPanel}`}
          >
            <div className={monthFieldStyles.monthPickerHeading}>
              <Button fill="none" onClick={() => setVisible(false)}>
                取消
              </Button>
              <strong>选择统计月份</strong>
              <Button
                fill="none"
                color="primary"
                onClick={() => {
                  onChange(dayjs(draft).format('YYYY-MM'));
                  setVisible(false);
                }}
              >
                确定
              </Button>
            </div>
            <DatePickerView
              precision="month"
              value={draft}
              onChange={setDraft}
            />
            {help}
          </div>
        </Popup>
      ) : (
        <DatePicker
          style={wheelPickerStyle}
          visible={visible}
          precision="month"
          value={dayjs(value).toDate()}
          onClose={() => setVisible(false)}
          onConfirm={(date) => {
            onChange(dayjs(date).format('YYYY-MM'));
            setVisible(false);
          }}
        />
      )}
    </>
  );
}
