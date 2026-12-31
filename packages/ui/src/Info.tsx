import { type ReactNode } from 'react';

/**
 * 键值行。详情页逐行展示字段。
 * label 传字段名，子元素展示已格式化的值。
 *
 * @example
 * ```tsx
 * <Info label="月租金">{rent}</Info>
 * ```
 */
export function Info({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="tw:py-md tw:divider-b tw:items-baseline tw:flex tw:gap-md tw:justify-between">
      <span className="tw:shrink-0 tw:max-w-[46%] tw:text-caption tw:text-secondary">
        {label}
      </span>
      <b className="tw:text-right tw:min-w-0 tw:wrap-anywhere tw:font-[550]">
        {children}
      </b>
    </div>
  );
}
