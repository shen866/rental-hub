import PickerField from './PickerField';

type StatusFilterProps<Value extends string> = {
  options: Array<{ label: string; value: Value }>;
  value: Value;
  onChange: (value: Value) => void;
};

/** 列表状态使用同一个紧凑的单选入口，显示当前筛选状态。 */
export default function StatusFilter<Value extends string>({
  options,
  value,
  onChange,
}: StatusFilterProps<Value>) {
  return (
    <PickerField
      title="筛选状态"
      triggerVariant="text"
      options={options}
      value={[value]}
      onChange={([next]) => onChange(next)}
    />
  );
}
