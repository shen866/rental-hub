import { Button, DatePicker } from 'antd-mobile';
import dayjs from 'dayjs';
import { useState } from 'react';

/** 表单日期字段，确认后才回写 YYYY-MM-DD。 */
export default function DateField({
  value,
  onChange = () => undefined,
  placeholder = '请选择日期',
}: {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <Button
        block
        fill="outline"
        color="default"
        onClick={() => setVisible(true)}
      >
        {value || placeholder}
      </Button>
      <DatePicker
        visible={visible}
        value={value ? dayjs(value).toDate() : dayjs().toDate()}
        onClose={() => setVisible(false)}
        onConfirm={(date) => {
          onChange(dayjs(date).format('YYYY-MM-DD'));
          setVisible(false);
        }}
      />
    </>
  );
}
