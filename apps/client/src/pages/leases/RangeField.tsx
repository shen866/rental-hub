import { useId } from 'react';
import { FieldStack, TextInput } from '../../components/ui';

/**
 * 数值区间。按租金上下限筛选。
 * value 依次放最低值和最高值，onChange 返回两个字符串。
 *
 * @example
 * ```tsx
 * <RangeField label={label} value={value} onChange={onChange} />
 * ```
 */
export function RangeField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: readonly string[];
  onChange: (pair: [string, string]) => void;
  disabled?: boolean;
}) {
  const [low = '', high = ''] = value;
  const errorId = useId();
  const invalid = !!low && !!high && Number(low) > Number(high);
  return (
    <FieldStack disabled={disabled}>
      <legend className="tw:p-0 tw:mb-sm tw:font-semibold tw:text-body-size">
        {label}
      </legend>
      <div className="tw:grid tw:grid-cols-[1fr_auto_1fr] tw:items-center tw:gap-2.5">
        {['最低', '最高'].map((title, i) => (
          <div key={title} className="tw:contents">
            {i === 1 && (
              <span className="tw:text-secondary tw:text-caption">至</span>
            )}
            <TextInput
              decimal
              min={0}
              placeholder={title}
              aria-label={title + label}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              value={i ? high : low}
              onChange={(e) =>
                onChange(i ? [low, e.target.value] : [e.target.value, high])
              }
            />
          </div>
        ))}
      </div>
      {invalid && (
        <small id={errorId} role="alert">
          最低值不能超过最高值
        </small>
      )}
    </FieldStack>
  );
}
