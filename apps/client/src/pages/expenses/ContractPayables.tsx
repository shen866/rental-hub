import type { Expense } from '@rental-hub/api-client';
import { Button, Card, Info } from '@rental-hub/ui';
import { money } from '../../lib/money';
import { balance } from './expenseSummary';

/** 合同只按本期账单累计，每笔的待追回与其他单据的待付分别展示。 */
export function ContractPayables({
  bills,
  inspect,
}: {
  bills: Expense[];
  inspect: (id: string) => void;
}) {
  const sum = (value: (bill: Expense) => number) =>
    money(
      bills.reduce((total, bill) => total + Math.round(value(bill) * 100), 0) /
        100,
    );
  const recovery = bills.some((b) => balance(b) < 0);
  return (
    <Card stack>
      <h3>房东账款 · 本期已确认</h3>
      {!bills.length ? (
        <small>本期暂无已确认账款，水电估算不计入应付。</small>
      ) : (
        <>
          <Info label="应付合计">{sum((b) => b.totalAmount)}</Info>
          <Info label="累计已付">{sum((b) => b.paidAmount)}</Info>
          {bills.some((b) => b.settlementOffsetAmount !== 0) && (
            <Info label="非现金冲抵">
              {sum((b) => b.settlementOffsetAmount)}
            </Info>
          )}
          <Info label="待付">{sum((b) => Math.max(0, balance(b)))}</Info>
          {recovery && (
            <Info label="待追回">{sum((b) => Math.max(0, -balance(b)))}</Info>
          )}
          {bills.map((b) => (
            <div key={b.id}>
              <Button appearance="link" onClick={() => inspect(b.id)}>
                {b.utilityContractId
                  ? '总表水电'
                  : b.billKind === 'UTILITY'
                    ? '合同水电'
                    : b.billKind === 'RENT'
                      ? '房东租金'
                      : '合同合并单'}{' '}
                · {money(b.totalAmount)}
              </Button>
              <small className="tw:block">
                到期 {b.dueDate.slice(0, 10)} · 已付 {money(b.paidAmount)} ·{' '}
                {balance(b) < 0 ? '待追回' : '待付'}{' '}
                {money(Math.abs(balance(b)))}
              </small>
            </div>
          ))}
          <small>
            按账期开始月归集合同账单，总表水电按读数月归集。点开单据可核对付款记录。
          </small>
        </>
      )}
    </Card>
  );
}
