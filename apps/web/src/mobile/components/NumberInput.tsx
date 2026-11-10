import { Stepper } from 'antd-mobile';

export default function NumberInput({
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  digits = 2,
  ariaLabel,
  disabled,
}: {
  value?: number | null;
  onChange?: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  digits?: number;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <Stepper
      allowEmpty
      value={value}
      onChange={onChange}
      min={min}
      max={max}
      step={step}
      digits={digits}
      disabled={disabled}
      aria-label={ariaLabel}
    />
  );
}
