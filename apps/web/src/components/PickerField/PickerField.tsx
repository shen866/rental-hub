import { DownOutline } from 'antd-mobile-icons';
import { Picker } from 'antd-mobile';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import pickerStyles from './PickerField.module.css';
import styles from '../../styles/fields.module.css';

type PickerOption<Value extends string> = { label: string; value: Value };

/** 单选表单字段，保留数组值并在确认时更新。 */
export default function PickerField<Value extends string>({
  title,
  options,
  value,
  onChange,
  triggerVariant,
  disabled,
}: {
  title: string;
  options: PickerOption<Value>[];
  value?: Value[];
  onChange?: (value: Value[]) => void;
  disabled?: boolean;
  triggerVariant?: 'text' | 'inline';
}) {
  const desktop = useDesktopLayout();
  const selected = options.find((option) => option.value === value?.[0]);

  if (desktop)
    return (
      <select
        className={
          triggerVariant === 'inline'
            ? pickerStyles.inlineTrigger
            : triggerVariant === 'text'
              ? pickerStyles.compactSelect
              : styles.mobileSelect
        }
        aria-label={title}
        value={selected?.value ?? ''}
        disabled={disabled || !options.length}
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
      className={styles.wheelPicker}
      title={title}
      columns={[options]}
      value={value}
      onConfirm={([next]) => {
        const option = options.find(({ value }) => value === next);
        if (option) onChange?.([option.value]);
      }}
    >
      {(_, { open }) => (
        <button
          type="button"
          className={
            triggerVariant === 'inline'
              ? pickerStyles.inlineTrigger
              : triggerVariant === 'text'
                ? styles.textTrigger
                : styles.fieldTriggerContent
          }
          aria-label={selected ? `${title}：${selected.label}` : title}
          disabled={disabled || !options.length}
          onClick={open}
          aria-haspopup="dialog"
        >
          <span className={styles.fieldTriggerValue}>
            {selected?.label ?? title}
          </span>
          <DownOutline aria-hidden="true" />
        </button>
      )}
    </Picker>
  );
}
