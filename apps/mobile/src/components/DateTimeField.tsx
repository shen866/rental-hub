import { wheelPickerStyle } from './FieldControls';
import { DatePicker } from 'antd-mobile';
import dayjs from 'dayjs';
import { useState } from 'react';
import FieldTrigger from './FieldTrigger';

/** 选择精确到分钟的预期完成时间，表单值使用 ISO 时间。 */
export default function DateTimeField({
  value,
  onChange = () => undefined,
  placeholder = '请选择时间',
}: {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <FieldTrigger
        calendar
        placeholder={placeholder}
        aria-expanded={visible}
        aria-label={
          value
            ? `选择时间，当前 ${dayjs(value).format('YYYY-MM-DD HH:mm')}`
            : placeholder
        }
        onClick={() => setVisible(true)}
      >
        {value ? dayjs(value).format('YYYY-MM-DD HH:mm') : undefined}
      </FieldTrigger>
      <DatePicker
        style={wheelPickerStyle}
        precision="minute"
        visible={visible}
        value={value ? dayjs(value).toDate() : new Date()}
        onClose={() => setVisible(false)}
        onConfirm={(date) => {
          onChange(dayjs(date).toISOString());
          setVisible(false);
        }}
      />
    </>
  );
}
