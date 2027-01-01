import { clsx } from 'clsx';
import { type ReactNode } from 'react';
import { DrawerFooter, Button, Card, Grid, TextInput } from '@rental-hub/ui';

/** 临时收费选项切换时同步项目名称、单价并重置数量。 */
export function ChargeFields({
  options,
  index,
  select,
  name,
  rename,
  rate,
  update,
  quantity,
  count,
  balance,
  received,
  collection,
  amount,
  error,
  disabled,
}: {
  options: { name: string; unit: string; rate: string | number }[];
  index: number;
  select: (i: number) => void;
  name: string;
  rename: (v: string) => void;
  rate: string;
  update: (v: string) => void;
  quantity: string;
  count: (v: string) => void;
  balance: string;
  received: boolean;
  collection: ReactNode;
  amount: string;
  error?: ReactNode;
  disabled: boolean;
}) {
  const unit = options[index]?.unit ?? '次';
  return (
    <>
      {' '}
      <Card stack>
        <h3>费用类型</h3>
        <Grid columns={2} gap="sm">
          {options.map((item, i) => (
            <Button
              appearance="plain"
              className={clsx(
                'tw:rounded-control tw:border tw:border-divider tw:wrap-anywhere',
                options.length % 2 === 1 &&
                  i === options.length - 1 &&
                  'tw:col-span-2',
                'tw:aria-pressed:text-accent tw:aria-pressed:border-accent tw:aria-pressed:bg-selected',
              )}
              key={i}
              type="button"
              aria-pressed={index === i}

              onClick={() => {
                select(i);
                rename(i === options.length - 1 ? '' : item.name);
                update(String(item.rate));
                count('1');
              }}
            >
              {item.name}
            </Button>
          ))}
        </Grid>
        <TextInput
          required
          label="收费项目"
          name="name"
          pattern=".*\S.*"
          maxLength={50}
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <Grid columns={2}>
          <TextInput
            label="单价（元）"
            name="rate"
            type="number"
            step="0.01"
            required
            min={0.01}
            value={rate}
            onChange={(e) => update(e.target.value)}
          />
          <TextInput
            name="quantity"
            label={'数量（' + unit + '）'}
            type="number"
            min={0.01}
            step="0.01"
            value={quantity}
            required
            onChange={(e) => count(e.target.value)}
          />
        </Grid>
      </Card>
      {collection}
      <DrawerFooter>
        {error}
        <div className="tw:flex tw:items-center tw:justify-between tw:mb-md">
          <div>
            本次收费
            <small className="tw:block">
              {received ? '收清后待收' : '加入后待收'} {balance}
            </small>
          </div>
          <b className="tw:text-total" aria-live="polite">
            {amount}
          </b>
        </div>
        <Button type="submit" disabled={disabled}>
          {received ? '确认出账并收清' : '加入待收账单'}
        </Button>
      </DrawerFooter>
    </>
  );
}
