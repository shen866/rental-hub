import { Button, DatePicker, DatePickerView, Popup } from 'antd-mobile';
import { CalendarOutline } from 'antd-mobile-icons';
import dayjs from 'dayjs';
import { useState } from 'react';
import type { ReactNode } from 'react';

/** 月份选择控件，值使用后端账期格式 YYYY-MM。 */
export default function MonthField({
  value,
  onChange,
  help,
}: {
  help?: ReactNode;
  value: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState(dayjs(value).toDate());
  return (
    <>
      <Button
        className="month-field"
        fill="none"
        aria-haspopup="dialog"
        aria-label={`选择账期，当前 ${value}`}
        onClick={() => {
          setDraft(dayjs(value).toDate());
          setVisible(true);
        }}
      >
        <CalendarOutline />
        {value}
      </Button>
      {help ? (
        <Popup
          visible={visible}
          onMaskClick={() => setVisible(false)}
          bodyStyle={{
            borderRadius: '16px 16px 0 0',
            maxHeight: '80dvh',
            overflowY: 'auto',
          }}
        >
          <div className="month-picker-panel">
            <div className="month-picker-heading">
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
