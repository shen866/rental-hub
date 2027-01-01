import type { TransferHandoverDto } from '@rental-hub/api-client';
import { type LeaseDetailResponseDto } from '@rental-hub/api-client';
import { KeyHandover } from '../../components/business/KeyHandover';
import { ReadingFields } from '../../components/business';
import {
  DrawerFooter,
  Card,
  Button,
  DateField,
  Flex,
  FormItem,
  Grid,
  TextInput,
} from '@rental-hub/ui';
import { MonthlyFees } from './MonthlyFees';
/** 试算结果展示时隐藏原表单以保留用户输入。 */
export function TransferTerms({
  lease,
  balance,
  offset,
  rent,
  reviewing,
  edit,
  pending,
}: {
  lease: LeaseDetailResponseDto;
  balance: TransferHandoverDto;
  offset: boolean;
  rent?: number;
  reviewing: boolean;
  edit: () => void;
  pending: boolean;
}) {
  const end = lease.endDate?.slice(0, 10);
  const original = lease.transferDefaults ?? lease;
  const months = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[original.rentCycle];
  const fees = original.effectiveFees ?? original.fees;
  return (
    <Flex direction="column" gap="card-gap" hidden={reviewing}>
      <small>旧房计租至交接前一日，新房当日起按月计租并收首期。</small>
      {fees.length > 0 && (
        <MonthlyFees
          title="原合同附加费"
          min={0}
          hint="原约费用已折算为每月金额，填 0 停收。"
          rows={fees.map((fee, index) => ({
            key: fee.name,
            amountField: 'fee' + index,
            name: fee.name,
            amount: Math.round((fee.amount * 100) / months) / 100,
          }))}
        />
      )}
      <Card stack>
        <h3>原房 · {lease.room.roomNo} 室</h3>
        <small>
          上次读数 · 水 {balance.water.previousValue ?? '—'} 吨 · 电{' '}
          {balance.power.previousValue ?? '—'} 度
        </small>
        <ReadingFields
          water="finalWater"
          minWater={balance.water.previousValue ?? 0}
          minPower={balance.power.previousValue ?? 0}
          power="finalPower"
          suffix="终值"
        />
      </Card>
      <Card stack>
        <h3>新房底数</h3>
        <ReadingFields
          water="initialWater"
          power="initialPower"
          suffix="底数"
          initialWater={lease.plannedWaterReading}
          initialPower={lease.plannedPowerReading}
        />
        <small>请按现场读数核对新房底数。</small>
      </Card>
      {balance.keyHolding !== 0 || balance.keyDepositBalance > 0 ? (
        <KeyHandover
          key={balance.keyHolding + '/' + balance.keyDepositBalance}
          holding={balance.keyHolding}
          balance={balance.keyDepositBalance}
          note={lease.planNote}
        />
      ) : (
        <TextInput
          label="交接说明（选填）"
          multiline
          rows={2}
          name="inspection"
          defaultValue={lease.planNote}
        />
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
          onChange={edit}

          min={balance.handoverDate}
          defaultValue={end}
        />
      </FormItem>
      {!reviewing && (
        <DrawerFooter>
          <Button type="submit" disabled={pending}>
            核对换房结算
          </Button>
        </DrawerFooter>
      )}
    </Flex>
  );
}
