import { type ReactNode } from 'react';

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
  tone?: 'lease' | 'apt' | 'fin' | 'team';
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <section
      style={{ background: 'var(--' + tone + ')' }}
      className="tw:rounded-card tw:p-card-pad tw:text-inverse tw:grid tw:gap-sm tw:[&_small]:text-inverse/85"
    >
      <h2 className="tw:text-total tw:my-0.75">{title}</h2>
      {detail && <small>{detail}</small>}
      {children}
    </section>
  );
}
