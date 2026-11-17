import { Button } from 'antd-mobile';
import viewSwitchStyles from './ViewSwitch.module.css';

/** 用并列按钮切换显示方式，并标识当前选项。 */
export default function ViewSwitch<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <div
      className={viewSwitchStyles.viewSwitch}
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <Button
          key={option.value}
          size="small"
          fill={value === option.value ? 'solid' : 'none'}
          color={value === option.value ? 'primary' : 'default'}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}
