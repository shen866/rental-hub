import { List, Tag } from 'antd-mobile';
import {
  billName,
  billCategoryLabels,
  type BillStatementDto,
} from '@rental-hub/api-client';
import { formatDate, formatMoney } from '../../../lib/format';
import { billStatusLabels } from '../../../lib/labels';

/** 在所属账单内部列出票面金额、计费期间及费用核销进度。 */
export default function StatementFees({
  statement,
  onSelect,
}: {
  statement: BillStatementDto;
  onSelect: (feeId: string) => void;
}) {
  return (
    <section>
      <h3
        className="flex items-center gap-2.5 [&_small]:text-muted [&_small]:text-[13px] justify-between my-3 mx-0
        text-[17px] [&_small]:font-normal"
      >
        费用明细 <small>{statement.fees.length} 项</small>
      </h3>
      <List className="[:root_&]:[--border-top:none]">
        {statement.fees.map((fee) => {
          const outstanding =
            (Math.round((fee.confirmedAmount ?? fee.totalAmount ?? 0) * 100) -
              Math.round(fee.paidAmount * 100)) /
            100;
          const settled = ['PAID', 'VOID', 'UNVERIFIED', 'PENDING'].includes(
            fee.status,
          );
          const progress =
            fee.confirmation !== 'CONFIRMED' || fee.totalAmount == null
              ? '金额待确认'
              : fee.status === 'WRITTEN_OFF'
                ? `剩余可追缴 ${formatMoney(Math.max(0, outstanding))}`
                : settled || !outstanding
                  ? `已核销 ${formatMoney(fee.paidAmount)}`
                  : `${outstanding < 0 ? '待退' : '待收'} ${formatMoney(Math.abs(outstanding))}`;
          return (
            <List.Item key={fee.id}>
              <button
                type="button"
                className="[&>span]:flex [&>span]:items-center [&>span]:gap-2.5 [&_small]:text-muted [&_small]:text-[13px]
                  [&>span:last-child>span]:text-muted [&>span:last-child>span]:text-[13px] [&>span]:justify-between
                  block w-full cursor-pointer border-0 bg-transparent p-0 text-left [font:inherit] text-ink [&_small]:block [&_small]:my-2 [&_small]:mx-0
                  [&_strong]:[overflow-wrap:anywhere] [&_b]:[overflow-wrap:anywhere]"
                onClick={() => onSelect(fee.id)}
              >
                <span>
                  <strong>
                    {billName(fee)}{' '}
                    <Tag
                      fill="outline"
                      className="brand-foreground"
                      color="primary"
                    >
                      {billCategoryLabels[fee.category]}
                    </Tag>
                  </strong>
                  <b>{formatMoney(fee.issuedAmount ?? null)}</b>
                </span>
                <small>
                  计费期间 · {formatDate(fee.periodStart)} 至{' '}
                  {formatDate(fee.periodEnd)}
                </small>
                {fee.note && <small>{fee.note}</small>}
                <span>
                  <span>{billStatusLabels[fee.status]}</span>
                  <span>{progress}</span>
                </span>
              </button>
            </List.Item>
          );
        })}
      </List>
    </section>
  );
}
