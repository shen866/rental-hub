import { clsx } from 'clsx';
import { type ReactNode } from 'react';

export const tones = [
  'success',
  'warning',
  'error',
  'info',
  'neutral',
  'purple',
] as const;
/**
 * 状态标签。在卡片上区分已收、逾期等状态。
 * 用 tone 表达状态，标签文字说明具体含义。
 *
 * @example
 * ```tsx
 * <Tag tone="success">已收清</Tag>
 * ```
 */
export function Tag({
  tone,
  compact = false,
  children,
}: {
  compact?: boolean;
  tone: (typeof tones)[number];
  children: ReactNode;
}) {
  return (
    <span
      className={clsx(
        'tw:text-micro tw:font-semibold tw:rounded-tag tw:whitespace-nowrap',
        compact
          ? 'tw:py-0.5 tw:px-1.5 tw:max-narrow:text-fine tw:max-narrow:px-xs'
          : 'tw:py-0.75 tw:px-sm',
      )}
      style={{
        color: 'var(--' + tone + '-fg)',
        background: 'var(--' + tone + '-bg)',
      }}
    >
      {children}
    </span>
  );
}
