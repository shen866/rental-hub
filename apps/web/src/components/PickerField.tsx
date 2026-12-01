import { wheelPickerStyle } from './FieldControls';
import { Picker } from 'antd-mobile';
import useDesktopLayout from '../hooks/useDesktopLayout';
import styles from './FieldControls.module.css';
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
  const desktop = useDesktopLayout();
  const selected = options.find((option) => option.value === value?.[0]);

  if (desktop)
    return (
      <select
        className={
          triggerVariant === 'text' ? styles.compactSelect : styles.mobileSelect
        }
        aria-label={title}
        value={selected?.value ?? ''}
        disabled={!options.length}
        onChange={(event) => {
          const option = options.find(
            (item) => item.value === event.currentTarget.value,
          );
          if (option) onChange?.([option.value]);
        }}
      >
        {!selected && (
          <option value="" disabled>
            {title}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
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
