import { Selector } from './FieldControls';
import styles from './StatusFilter.module.css';

type StatusFilterProps<Value extends string> = {
  options: Array<{ label: string; value: Value }>;
  value: Value;
  onChange: (value: Value) => void;
};

/** 列表状态分段筛选，保持各列表的选择外观和交互一致。 */
export default function StatusFilter<Value extends string>({
  options,
  value,
  onChange,
}: StatusFilterProps<Value>) {
  return (
    <Selector
      className={styles.statusFilter}
      columns={options.length}
      showCheckMark={false}
      options={options}
      value={[value]}
      onChange={([next]) => {
        if (next) onChange(next);
      }}
    />
  );
}
