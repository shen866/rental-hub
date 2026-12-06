import { DownOutline } from 'antd-mobile-icons';
import { Picker } from 'antd-mobile';
import useDesktopLayout from '../../hooks/useDesktopLayout';

type PickerOption<Value extends string> = { label: string; value: Value };

/**
 * 用桌面原生下拉框或手机 Picker 选择固定选项中的一项。
 * 表单值为只包含一个选项标识的数组。桌面选择后立即回写，手机确认后回写。
 */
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
            ? 'inline-flex items-center gap-1 m-0 p-0 border-0 bg-transparent [font:inherit] text-inherit cursor-pointer'
            : triggerVariant === 'text'
              ? 'max-w-full min-h-(--field-height) text-primary bg-transparent border-0'
              : '[:root_&]:w-full [:root_&]:min-w-0 [:root_&]:min-h-(--field-height) [:root_&]:py-1 [:root_&]:px-(--field-padding) [:root_&]:border [:root_&]:border-solid [:root_&]:border-field-border [:root_&]:rounded-field [:root_&]:bg-field-surface [:root_&]:text-ink [:root_&]:text-ui-body [:root_&:disabled]:opacity-40 [:root_&:disabled]:cursor-not-allowed [:root_&:focus-visible]:[outline:2px_solid_var(--field-focus)] [:root_&:focus-visible]:[outline-offset:-2px]'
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
      className="[:root_&]:h-[min(300px,calc(75dvh_-_env(safe-area-inset-bottom,0px)))]"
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
              ? 'inline-flex items-center gap-1 m-0 p-0 border-0 bg-transparent [font:inherit] text-inherit cursor-pointer'
              : triggerVariant === 'text'
                ? 'field-trigger [:root_&]:w-auto [:root_&]:border-0 [:root_&]:bg-transparent [:root_&]:text-primary'
                : 'field-trigger'
          }
          aria-label={selected ? `${title}：${selected.label}` : title}
          disabled={disabled || !options.length}
          onClick={open}
          aria-haspopup="dialog"
        >
          <span className="overflow-hidden whitespace-nowrap text-ellipsis">
            {selected?.label ?? title}
          </span>
          <DownOutline aria-hidden="true" />
        </button>
      )}
    </Picker>
  );
}
