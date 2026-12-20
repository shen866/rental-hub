import type { ReactNode } from 'react';
import { Info } from '../ui/Controls';
import { Card } from '../ui/Layout';
import { money } from '../../lib/money';

export function CashRow({
  source,
  direction,
  amount,
  reference,
  reversed,
  children,
}: {
  source: string;
  direction: '收款' | '付款' | '退款' | '押金';
  amount: number;
  reference: string;
  reversed?: boolean;
  children?: ReactNode;
}) {
  return (
    <Card stack>
      <Info label={source}>
        {direction} {money(amount)}
      </Info>
      <small>
        {reference}
        {reversed && ' · 已冲正'}
      </small>
      {children}
    </Card>
  );
}
export function ReceivableSummary({
  due,
  paid,
  balance,
  deposit,
}: {
  due: number;
  paid: number;
  balance: number;
  deposit?: number;
}) {
  return (
    <Card stack>
      <Info label="应收">{money(due)}</Info>
      <Info label="实收">{money(paid)}</Info>
      <Info label={balance < 0 ? '待退' : '待收'}>
        {money(Math.abs(balance))}
      </Info>
      {deposit != null && (
        <Info label="押金（不计收入）">{money(deposit)}</Info>
      )}
    </Card>
  );
}
