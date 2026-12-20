import type { ReactNode } from 'react';
import { Button, Info } from '../ui/Controls';
import { Card, FieldPair } from '../ui/Layout';
import { AmountInput, TextInput } from '../ui/Inputs';
import { money } from '../../lib/money';

type Terms = {
  start: string;
  end?: string;
  rent: number;
  deposit: number;
  cycle: string;
  effective?: string;
  first?: number;
};
/** 变更时逐行比较，首期金额由调用方提供。 */
export function LeaseTerms({
  value,
  previous,
  children,
}: {
  value: Terms;
  previous?: Terms;
  children?: ReactNode;
}) {
  const fields = (v: Terms) => ({
    租期: v.start + ' 至 ' + (v.end || '不定期'),
    整期租金: money(v.rent),
    押金: money(v.deposit),
    付款周期: v.cycle,
    生效日: v.effective ?? v.start,
    首期金额: v.first == null ? '待试算' : money(v.first),
  });
  const before = previous && fields(previous);
  return (
    <Card stack>
      {Object.entries(fields(value)).map(([label, text]) => (
        <Info key={label} label={label}>
          {before && before[label as keyof typeof before] !== text && (
            <del>{before[label as keyof typeof before]} → </del>
          )}
          {text}
        </Info>
      ))}
      {children}
    </Card>
  );
}
type Fee = { id: string; name: string; amount: string; locked?: boolean };
export function FeeEditor({
  items,
  onChange,
  disabled,
}: {
  items: Fee[];
  onChange: (items: Fee[]) => void;
  disabled?: boolean;
}) {
  const update = (id: string, patch: Partial<Fee>) =>
    onChange(items.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  return (
    <fieldset className="stack" disabled={disabled}>
      <legend>约定费用</legend>
      {items.map((f) => (
        <div key={f.id}>
          <FieldPair>
            <label>
              费用名称
              <TextInput
                required
                readOnly={f.locked}
                value={f.name}
                onChange={(e) => update(f.id, { name: e.target.value })}
              />
            </label>
            <label>
              金额（元）
              <AmountInput
                min={0}
                required
                readOnly={f.locked}
                value={f.amount}
                onChange={(e) => update(f.id, { amount: e.target.value })}
              />
            </label>
          </FieldPair>
          {!f.locked && (
            <Button
              variant="link"
              onClick={() => onChange(items.filter((row) => row.id !== f.id))}
            >
              移除费用
            </Button>
          )}
        </div>
      ))}
      <Button
        variant="link"
        onClick={() =>
          onChange([
            ...items,
            { id: crypto.randomUUID(), name: '', amount: '' },
          ])
        }
      >
        新增费用
      </Button>
    </fieldset>
  );
}
