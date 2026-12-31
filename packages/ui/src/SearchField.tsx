import type { ComponentProps, ReactNode } from 'react';
import { TextInput } from './TextInput';

/**
 * 搜索输入。统一 type="search" 与字符串回调，样式和其余输入属性沿用 TextInput。
 * value/onChange 受控；label 或 aria-label 至少提供一个可访问名称。
 *
 * @example
 * ```tsx
 * <SearchField aria-label="搜索账单" value={keyword} onChange={search} placeholder="搜索租客、公寓或房号" />
 * ```
 */
export function SearchField({
  value,
  onChange,
  ...props
}: Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange'> & {
  label?: ReactNode;
  error?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <TextInput
      type="search"
      {...props}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
