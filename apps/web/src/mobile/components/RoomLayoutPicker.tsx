import { Button, Picker } from 'antd-mobile';

const columns = [
  [
    '单间',
    '一室一厅',
    '两室一厅',
    '三室一厅',
    '一居室',
    '两居室',
    '三居室',
    '其他',
  ].map((value) => ({ label: value, value })),
];

interface RoomLayoutPickerProps {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
}

/** 户型选择器：将 antd-mobile Picker 适配为受控表单项。 */
export default function RoomLayoutPicker({
  value,
  onChange,
  placeholder = '请选择户型',
}: RoomLayoutPickerProps) {
  return (
    <Picker
      columns={columns}
      value={value ? [value] : []}
      onConfirm={(values) => onChange?.(String(values[0] ?? ''))}
    >
      {(_, actions) => (
        <Button block fill="outline" onClick={actions.open}>
          {value || placeholder}
        </Button>
      )}
    </Picker>
  );
}
