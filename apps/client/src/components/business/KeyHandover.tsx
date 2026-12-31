import { useState } from 'react';
import { money } from '../../lib/money';
import { Card, Flex, Grid, Info, TextInput } from '@rental-hub/ui';

/** 退房与换房以当前持有量和余额为默认值，实际扣除金额以结算预览为准。 */
export function KeyHandover({
  holding,
  balance,
  note,
}: {
  holding?: number;
  balance: number;
  note?: string;
}) {
  const [refund, setRefund] = useState(balance.toFixed(2));
  const valid =
    refund !== '' &&
    Number(refund) >= 0 &&
    Number(refund) <= balance &&
    Number(Number(refund).toFixed(2)) === Number(refund);
  const deduction =
    (Math.round(balance * 100) - Math.round(Number(refund) * 100)) / 100;
  return (
    <Card stack>
      <Flex justify="space-between" align="center" wrap gap="sm">
        <h3>钥匙交接</h3>
        <small>
          {holding == null ? '持有数量待核对' : '持有 ' + holding + ' 把'} ·
          押金 {money(balance)}
        </small>
      </Flex>
      <Grid columns={2} className="tw:items-start">
        <TextInput
          label="交还钥匙（把）"
          name="keys"
          type="number"
          step={1}
          required
          min={0}
          max={holding ?? undefined}
          defaultValue={holding ?? ''}
        />
        <TextInput
          label="退还押金（元）"
          name="keyRefund"
          decimal
          required
          min={0}
          max={balance}
          value={refund}
          onChange={(e) => setRefund(e.target.value)}
        />
      </Grid>
      <div aria-live="polite">
        <Info label="扣除押金">{valid ? money(deduction) : '—'}</Info>
      </div>
      <small>未退部分将扣除，请按实际交接填写。</small>
      <TextInput
        label="交接说明（选填）"
        name="inspection"
        multiline
        rows={2}
        defaultValue={note ?? ''}
      />
    </Card>
  );
}
