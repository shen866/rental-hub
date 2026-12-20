import { money } from '../../lib/money';
import { Card } from '../ui/Layout';
/** 汇总使用服务端结算净额，明细只按原始正负号展示。 */
export function SettlementBreakdown({
  title,
  items,
  net,
}: {
  title: string;
  items: readonly { name: string; amount: number }[];
  net: number;
}) {
  return (
    <Card as="section" stack>
      <h3>{title}</h3>
      {items.map((item, i) => (
        <div key={i} className="line">
          {item.name}
          <strong>{money(item.amount)}</strong>
        </div>
      ))}
      <strong>
        {net < 0 ? '应退' : net > 0 ? '应补收' : '两清'} {money(Math.abs(net))}
      </strong>
    </Card>
  );
}
