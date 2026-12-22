import { clsx } from 'clsx';
import { type ReactNode } from 'react';

const backgrounds = {
  lease: 'tw:bg-lease',
  apt: 'tw:bg-apt',
  fin: 'tw:bg-fin',
  team: 'tw:bg-team',
};

/**
 * 业务摘要。按业务区分租约、公寓、财务和团队摘要。
 * 设置 title 和 detail，tone 可选 lease、apt、fin、team，指标放入子元素。
 *
 * @example
 * ```tsx
 * <Brief tone="fin" title="本月收款">{total}</Brief>
 * ```
 */
export function Brief({
  tone = 'lease',
  title,
  detail,
  children,
}: {
  title: string;
  tone?: keyof typeof backgrounds;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <section
      className={clsx(
        backgrounds[tone],
        'tw:grid tw:gap-sm tw:p-card-pad',
        'tw:rounded-card tw:text-inverse tw:[&_small]:text-inverse/85',
      )}
    >
      <h2 className="tw:text-total tw:my-0.75">{title}</h2>
      {detail && <small>{detail}</small>}
      {children}
    </section>
  );
}
