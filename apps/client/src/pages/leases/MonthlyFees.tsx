import type { FeeOptionDto } from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import {
  Button,
  Card,
  Choice,
  FormItem,
  Grid,
  Info,
  TextInput,
} from '../../components/ui';
import { money } from '../../lib/money';

type Fee = {
  key: string;
  amountField: string;
  nameField?: string;
  name?: string;
  amount?: number;
};
type Option = Pick<FeeOptionDto, 'name' | 'defaultPrice' | 'cycle'>;

/** 费用目录只提供按月默认价。原合同费用保持只读名称，允许将金额调到零。 */
export function MonthlyFees({
  rows,
  options,
  remove,
  children,
  hint,
  min = 0.01,
  title = '每月附加费',
}: {
  rows: Fee[];
  options?: Option[];
  remove?: (key: string) => void;
  children?: ReactNode;
  hint: string;
  min?: number;
  title?: string;
}) {
  const [changes, set] = useState<
    Record<string, { name: string; amount: string }>
  >({});
  const fields = rows.map((row) => ({
    ...row,
    name: changes[row.key]?.name ?? row.name ?? '',
    amount: changes[row.key]?.amount ?? String(row.amount ?? ''),
  }));
  const ready = fields.every(
    ({ amount }) =>
      amount !== '' &&
      Number(amount) >= min &&
      Number(Number(amount).toFixed(2)) === Number(amount),
  );
  const cents = fields.reduce(
    (sum, row) => sum + Math.round(Number(row.amount) * 100),
    0,
  );
  function update(key: string, name: string, amount: string) {
    set((old) => ({ ...old, [key]: { name, amount } }));
  }
  return (
    <Card stack>
      <h3>{title}</h3>
      {fields.map(({ key, name, nameField, amountField, amount }) => (
        <div key={key}>
          <Grid columns={2} className="tw:items-start">
            {options ? (
              <FormItem label="费用名称">
                <Choice
                  label="费用名称"
                  name={nameField}
                  value={name}
                  required
                  options={[
                    { value: '', label: '请选择', disabled: true },
                    ...options.map((o) => ({
                      value: o.name,
                      label: o.name,
                      disabled: fields.some(
                        (r) => r.key !== key && r.name === o.name,
                      ),
                    })),
                  ]}
                  onChange={(value) => {
                    const option = options.find((o) => o.name === value);
                    update(
                      key,
                      value,
                      option?.cycle === 'MONTHLY'
                        ? String(option.defaultPrice ?? '')
                        : '',
                    );
                  }}
                />
              </FormItem>
            ) : (
              <TextInput
                label="费用名称"
                name={nameField}
                value={name}
                readOnly={!nameField}
                required
                pattern=".*\S.*"
                maxLength={50}
                placeholder="输入名称"
                onChange={(e) => update(key, e.target.value, amount)}
              />
            )}
            <TextInput
              label="每月金额（元）"
              name={amountField}
              required
              decimal
              min={min}
              value={amount}
              onChange={(e) => update(key, name, e.target.value)}
            />
          </Grid>
          {remove && (
            <Button appearance="link" icon="Trash" onClick={() => remove(key)}>
              移除此项
            </Button>
          )}
        </div>
      ))}
      {children}
      <div aria-live="polite">
        <Info label="每月合计">{ready ? money(cents / 100) : '—'}</Info>
      </div>
      <small>{hint}</small>
    </Card>
  );
}
