import type { TransferHandoverDto } from '@rental-hub/api-client';
import { type LeaseDetailResponseDto } from '@rental-hub/api-client';
import { ReadingFields } from '../../components/business';
import {
  DrawerFooter,
  Button,
  DateField,
  Flex,
  FormItem,
  Grid,
  TextInput,
} from '../../components/ui';
import { money } from '../../lib/money';
/** 试算结果展示时隐藏原表单以保留用户输入。 */
export function TransferTerms({
  lease,
  balance,
  offset,
  rent,
  reviewing,
  pending,
}: {
  lease: LeaseDetailResponseDto;
  balance: TransferHandoverDto;
  offset: boolean;
  rent?: number;
  reviewing: boolean;
  pending: boolean;
}) {
  const end = lease.endDate?.slice(0, 10);
  const original = lease.transferDefaults ?? lease;
  const months = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[original.rentCycle];
  const fees = original.effectiveFees ?? original.fees;
  return (
    <Flex direction="column" gap="card-gap" hidden={reviewing}>
      <small>
        旧房计租至交接前一日，新房当日起按月计租并收首期。附加费按原约折算，填 0
        停收。
      </small>
      {fees.map((fee, index) => (
        <FormItem as="label" key={fee.name}>
          {fee.name}（元 / 月）
          <TextInput
            required
            type="number"
            min="0"
            step=".01"
            name={'fee' + index}
            defaultValue={Math.round((fee.amount * 100) / months) / 100}
          />
        </FormItem>
      ))}
      <strong>原房水电交接</strong>
      <small>
        上次读数 · 水 {balance.water.previousValue ?? '—'} 吨 · 电{' '}
        {balance.power.previousValue ?? '—'} 度
      </small>
      <ReadingFields
        water="finalWater"
        minWater={balance.water.previousValue ?? 0}
        minPower={balance.power.previousValue ?? 0}
        power="finalPower"
        suffix="终读数（原房）"
      />
      <Grid columns={2}>
        <TextInput
          label="新房水表底数"
          required
          type="number"
          step=".01"
          min="0"
          name="initialWater"
          defaultValue={lease.plannedWaterReading}
        />
        <TextInput
          label="新房电表底数"
          required
          type="number"
          step=".01"
          min="0"
          name="initialPower"
          defaultValue={lease.plannedPowerReading}
        />
      </Grid>
      {(balance.keyHolding !== 0 || balance.keyDepositBalance > 0) && (
        <Grid columns={2}>
          <TextInput
            label="交还钥匙（把）"
            type="number"
            required
            min="0"
            step="1"
            max={balance.keyHolding ?? undefined}
            name="keys"
          />
          <FormItem as="label">
            退还钥匙押金（最多 {money(balance.keyDepositBalance)}
            ，未退部分扣除）
            <TextInput
              type="number"
              required
              min="0"
              max={balance.keyDepositBalance}
              step=".01"
              name="keyRefund"
            />
          </FormItem>
        </Grid>
      )}
      <Grid columns={2}>
        {[
          ['nextRent', '新月租', rent ?? undefined],
          [
            'nextDeposit',
            '新押金',
            offset
              ? Math.round(
                  (balance.roomDepositBalance - balance.unpaidAmount) * 100,
                ) / 100
              : balance.roomDepositBalance,
          ],
          ['transferFee', '换房费', 0],
        ].map(([key, label, initial]) => (
          <TextInput
            key={key}
            label={label}
            required
            name={String(key)}
            type="number"
            step=".01"
            min={key === 'nextRent' ? 0.01 : 0}
            readOnly={key === 'nextDeposit' && offset}
            defaultValue={initial}
          />
        ))}
      </Grid>
      <FormItem label="新到期日（留空为不定期）">
        <DateField
          label="新到期日（留空为不定期）"
          name="nextEnd"

          min={balance.handoverDate}
          defaultValue={end}
        />
      </FormItem>
      <TextInput
        label="交接说明"
        name="inspection"
        defaultValue={lease.planNote}
      />
      {!reviewing && (
        <DrawerFooter>
          <Button appearance="link" type="submit" disabled={pending}>
            试算换房
          </Button>
        </DrawerFooter>
      )}
    </Flex>
  );
}
