import { Button, DatePicker } from 'antd-mobile';
import { CalendarOutline } from 'antd-mobile-icons';
import dayjs from 'dayjs';
import { useState } from 'react';

/** 月份选择控件，值使用后端账期格式 YYYY-MM。 */
export default function MonthField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <Button
        className="month-field"
        fill="none"
        aria-haspopup="dialog"
        aria-label={`选择账期，当前 ${value}`}
        onClick={() => setVisible(true)}
      >
        <CalendarOutline />
        {value}
      </Button>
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
    </>
  );
}
