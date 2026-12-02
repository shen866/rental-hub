import { CalendarOutline } from 'antd-mobile-icons';
import { DatePicker, type DatePickerProps } from 'antd-mobile';
import dayjs from 'dayjs';
import { useState } from 'react';
import fieldStyles from '../styles/fields.module.css';

/** 表单日期字段，确认后才回写 YYYY-MM-DD。 */
export default function DateField({
  value,
  onChange = () => undefined,
  placeholder = '请选择日期',
  filter,
  minDate,
  maxDate,
  labelledBy,
}: {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  filter?: DatePickerProps['filter'];
  minDate?: string;
  maxDate?: string;
  labelledBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <button
        type="button"
        className={fieldStyles.fieldTriggerContent}
        aria-labelledby={labelledBy}
        aria-expanded={visible}
        aria-label={value ? `选择日期，当前 ${value}` : placeholder}
        onClick={() => setVisible(true)}
        aria-haspopup="dialog"
      >
        <span className={fieldStyles.fieldTriggerValue}>
          {value || placeholder}
        </span>
        <CalendarOutline aria-hidden="true" />
      </button>
      <DatePicker
        className={fieldStyles.wheelPicker}
        filter={filter}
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
