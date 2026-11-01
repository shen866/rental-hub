import { Button, DatePicker } from 'antd-mobile';
import { CalendarOutline } from 'antd-mobile-icons';
import { useCallback, useState } from 'react';
import { usePopupHistory } from '../hooks/usePopupHistory';

function formatDate(value: Date) {
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
}

export default function DateField({
  label,
  value = '',
  initialValue,
  onChange,
}: {
  label: string;
  value?: string;
  initialValue?: string;
  onChange?: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const requestClose = usePopupHistory(open, `date:${label}`, close);
  const selected =
    value || initialValue
      ? new Date(`${value || initialValue}T00:00:00`)
      : null;

  return (
    <>
      <Button
        fill="none"
        className="date-field-trigger"
        aria-haspopup="dialog"
        aria-label={`${label}，${value || '请选择日期'}`}
        onClick={() => setOpen(true)}
      >
        <span className={value ? '' : 'tenant-picker-placeholder'}>
          {value || '请选择日期'}
        </span>
        <CalendarOutline />
      </Button>
      <DatePicker
        visible={open}
        title={label}
        value={selected}
        precision="day"
        cancelText="取消"
        confirmText="确认"
        onClose={requestClose}
        onConfirm={(nextValue) => {
          onChange?.(formatDate(nextValue));
          requestClose();
        }}
      />
    </>
  );
}
