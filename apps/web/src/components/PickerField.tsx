import { DownOutline } from 'antd-mobile-icons';
import { Button, Picker } from 'antd-mobile';
import useDesktopLayout from '../hooks/useDesktopLayout';
import pickerStyles from './PickerField.module.css';
import pickerControlStyles from './picker.module.css';
import styles from '../styles/fields.module.css';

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
          triggerVariant === 'text'
            ? pickerStyles.compactSelect
            : styles.mobileSelect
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
        <Button
          aria-label={selected ? `${title}：${selected.label}` : title}
          disabled={!options.length}
          onClick={open}
          className={[
            styles.fieldTrigger,
            triggerVariant === 'text' ? pickerControlStyles.compactTrigger : '',
            triggerVariant !== 'text' && !selected ? styles.isPlaceholder : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-haspopup="dialog"
        >
          <span className={styles.fieldTriggerContent}>
            <span className={styles.fieldTriggerValue}>
              {selected?.label ?? title}
            </span>
            <DownOutline aria-hidden="true" />
          </span>
        </Button>
      )}
    </Picker>
  );
}
