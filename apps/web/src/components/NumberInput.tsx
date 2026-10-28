import { Stepper } from 'antd-mobile';

export default function NumberInput({
  value,
  onChange,
  min = 0,
  step = 1,
  digits = 2,
  ariaLabel,
}: {
  value?: number | null;
  onChange?: (value: number | null) => void;
  min?: number;
  step?: number;
  digits?: number;
  ariaLabel?: string;
}) {
  return (
    <Stepper
      allowEmpty
      value={value}
      onChange={onChange}
      min={min}
      step={step}
      digits={digits}
      aria-label={ariaLabel}
    />
  );
}
