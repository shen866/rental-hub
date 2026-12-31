import { clsx } from 'clsx';
import { money } from '../../lib/money';
import { Card } from '@rental-hub/ui';
import { lineClasses } from '@rental-hub/ui/styles';

/**
 * 结算明细。退房时核对分项及最终差额。
 * items 列出结算项目，net 使用业务侧给出的净额，title 说明结算对象。
 * 汇总使用服务端结算净额，明细只按原始正负号展示。
 *
 * @example
 * ```tsx
 * <SettlementBreakdown title="合并结算明细" items={items} net={net} />
 * ```
 */
export function SettlementBreakdown({
  title,
  items,
  net,
}: {
  title: string;
  items: readonly { id: string; name: string; amount: number }[];
  net: number;
}) {
  return (
    <Card as="section" stack>
      <h3>{title}</h3>
      {items.map((item) => (
        <div
          key={item.id}
          className={clsx(lineClasses, 'tw:py-sm tw:divider-b tw:tabular-nums')}
        >
          {item.name}
          <strong>{money(item.amount)}</strong>
        </div>
      ))}
      <strong className="tw:text-section-title tw:text-right tw:tabular-nums">
        {net < 0 ? '应退' : net > 0 ? '应补收' : '两清'} {money(Math.abs(net))}
      </strong>
    </Card>
  );
}
