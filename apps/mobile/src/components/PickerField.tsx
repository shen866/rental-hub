import { wheelPickerStyle } from './FieldControls';
import { Picker } from 'antd-mobile';
import FieldTrigger from './FieldTrigger';

type PickerOption<Value extends string> = { label: string; value: Value };

/** 单选表单字段，保留数组值并在确认时更新。 */
export default function PickerField<Value extends string>({
  title,
  options,
  value,
  onChange,
  triggerVariant,
}: {
  title: string;
  options: PickerOption<Value>[];
  value?: Value[];
  onChange?: (value: Value[]) => void;
  triggerVariant?: 'text';
}) {
  const selected = options.find((option) => option.value === value?.[0]);

  return (
    <Picker
      style={wheelPickerStyle}
      title={title}
      columns={[options]}
      value={value}
      onConfirm={([next]) => {
        const option = options.find(({ value }) => value === next);
        if (option) onChange?.([option.value]);
      }}
    >
      {(_, { open }) => (
        <FieldTrigger
          variant={triggerVariant}
          placeholder={title}
          aria-label={selected ? `${title}：${selected.label}` : title}
          disabled={!options.length}
          onClick={open}
        >
          {selected?.label}
        </FieldTrigger>
      )}
    </Picker>
  );
}
