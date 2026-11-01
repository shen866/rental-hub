import { Stepper } from 'antd-mobile';
import type { StepperRef } from 'antd-mobile/es/components/stepper';
import { useEffect, useRef } from 'react';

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
  const inputRef = useRef<StepperRef>(null);
  useEffect(() => {
    if (ariaLabel) {
      inputRef.current?.nativeElement?.setAttribute('aria-label', ariaLabel);
    }
  }, [ariaLabel]);
  return (
    <Stepper
      ref={inputRef}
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
