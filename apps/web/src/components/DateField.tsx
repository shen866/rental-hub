import { CalendarOutline } from 'antd-mobile-icons';
import { DatePicker } from 'antd-mobile';
import dayjs from 'dayjs';
import { useState } from 'react';

/** 表单日期字段，确认后才回写 YYYY-MM-DD。 */
export default function DateField({
  value,
  onChange = () => undefined,
  placeholder = '请选择日期',
  minDate,
  maxDate,
  labelledBy,
}: {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  minDate?: string;
  maxDate?: string;
  labelledBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <button
        type="button"
        className="field-trigger"
        aria-labelledby={labelledBy}
        aria-expanded={visible}
        aria-label={value ? `选择日期，当前 ${value}` : placeholder}
        onClick={() => setVisible(true)}
        aria-haspopup="dialog"
      >
        <span className="overflow-hidden whitespace-nowrap text-ellipsis">
          {value || placeholder}
        </span>
        <CalendarOutline aria-hidden="true" />
      </button>
      <DatePicker
        className="[:root_&]:h-[min(300px,calc(75dvh_-_env(safe-area-inset-bottom,0px)))]"
        min={minDate ? dayjs(minDate).toDate() : undefined}
        max={maxDate ? dayjs(maxDate).toDate() : undefined}
        visible={visible}
        value={dayjs(value || minDate || dayjs().format('YYYY-MM-DD')).toDate()}
        onClose={() => setVisible(false)}
        onConfirm={(date) => {
          onChange(dayjs(date).format('YYYY-MM-DD'));
          setVisible(false);
        }}
      />
    </>
  );
}
