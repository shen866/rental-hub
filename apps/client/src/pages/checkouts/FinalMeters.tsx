import type {
  CheckoutMeterBalanceDto,
  FinalMeterContextDto,
  MeterTransitionDto,
  SettleCheckoutDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { formFooterClasses } from '../../components/ui/styles';
import {
  Button,
  Card,
  Choice,
  Flex,
  FormItem,
  FormStack,
  Grid,
  TextInput,
} from '../../components/ui';
import { money } from '../../lib/money';
import { read } from '../../lib/operations';

type Reading = {
  value: string;
  kind: '' | MeterTransitionDto['kind'];
  old: string;
  initial: string;
  reason: string;
};
const blank: Reading = {
  value: '',
  kind: '',
  old: '',
  initial: '0',
  reason: '',
};
export type FinalReadings = Pick<
  SettleCheckoutDto,
  | 'finalWaterReading'
  | 'finalPowerReading'
  | 'waterTransition'
  | 'powerTransition'
  | 'meterNote'
>;
function transition(r: Reading) {
  return r.kind
    ? {
        kind: r.kind,
        oldFinalValue: Number(r.old),
        newInitialValue: Number(r.initial),
        reason: r.reason.trim(),
      }
    : undefined;
}
/** 计费起点已含历史衔接量，本次只叠加新旧表的差值。 */
function preview(m: FinalMeterContextDto, r: Reading) {
  if (
    !r.value ||
    m.billingStartValue == null ||
    (r.kind && (!r.old || !r.initial))
  )
    return;
  const usage =
    Math.round(
      (Number(r.value) -
        m.billingStartValue +
        (r.kind ? Number(r.old) - Number(r.initial) : 0)) *
        100,
    ) / 100;
  if (usage < 0) return;
  return { usage, cents: Math.round(usage * m.unitPrice * 100) };
}
/** 交接前先补齐周期账单，尾期水电与最终验收在同一事务落账。 */
export function FinalMeters({
  balance,
  allow,
  busy,
  next,
}: {
  balance: CheckoutMeterBalanceDto;
  allow: boolean;
  busy: boolean;
  next: (data: FinalReadings) => void;
}) {
  const [water, setWater] = useState(blank);
  const [power, setPower] = useState(blank);
  const w = preview(balance.water, water);
  const p = preview(balance.power, power);
  return (
    <FormStack
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy)
          next({
            finalWaterReading: Number(water.value),
            finalPowerReading: Number(power.value),
            waterTransition: transition(water),
            powerTransition: transition(power),
            meterNote:
              read(new FormData(e.currentTarget), 'meterNote') || undefined,
          });
      }}
    >
      {(['water', 'power'] as const).map((key) => {
        const isWater = key === 'water';
        const m = balance[key];
        const title = isWater ? '水表' : '电表';
        const unit = isWater ? '吨' : '度';
        const r = isWater ? water : power;
        const result = isWater ? w : p;
        const update = (patch: Partial<Reading>) =>
          (isWater ? setWater : setPower)({ ...r, ...patch });
        return (
          <Card key={key} as="section" stack>
            <Flex align="center" justify="space-between">
              <strong>{title}</strong>
              <b>
                {money(m.unitPrice)} / {unit}
              </b>
            </Flex>
            <Grid columns={allow ? 2 : 1}>
              <TextInput
                label={title + '本次读数'}
                decimal
                name={key}
                required
                min={r.kind ? Number(r.initial) : (m.previousValue ?? 0)}
                value={r.value}
                onChange={(e) => update({ value: e.target.value })}
              />
              {allow && (
                <FormItem label="读数衔接">
                  <Choice
                    label={title + '读数衔接'}
                    value={r.kind}
                    onChange={(v) =>
                      update({ kind: v as Reading['kind'], initial: '0' })
                    }
                    options={[
                      { value: '', label: '正常' },
                      { value: 'REPLACEMENT', label: '换表' },
                      { value: 'RESET', label: '回零' },
                    ]}
                  />
                </FormItem>
              )}
            </Grid>
            {r.kind && (
              <>
                <Grid columns={2}>
                  <TextInput
                    decimal
                    label={r.kind === 'RESET' ? '回零边界' : '旧表终值'}
                    name={key + 'Old'}
                    required
                    min={m.previousValue ?? 0}
                    value={r.old}
                    onChange={(e) => update({ old: e.target.value })}
                  />
                  <TextInput
                    decimal
                    label="新表底数"
                    required
                    name={key + 'New'}
                    min={0}
                    readOnly={r.kind === 'RESET'}
                    value={r.initial}
                    onChange={(e) => update({ initial: e.target.value })}
                  />
                </Grid>
                <TextInput
                  label="变更原因"
                  required
                  pattern=".*\S.*"
                  name={key + 'Reason'}
                  maxLength={500}
                  value={r.reason}
                  onChange={(e) => update({ reason: e.target.value })}
                />
              </>
            )}
            <small>
              上次 {m.previousValue ?? '—'}
              {unit} ·{' '}
              {result
                ? result.usage + unit + ' × 单价 = ' + money(result.cents / 100)
                : '待核对用量'}
            </small>
          </Card>
        );
      })}
      <TextInput
        multiline
        rows={2}
        label="抄表备注（选填）"
        name="meterNote"
        maxLength={300}
      />
      <strong>
        本次预计应收 {w && p ? money((w.cents + p.cents) / 100) : '—'}
      </strong>
      <small>
        先补齐周期账单，终读数和尾期费用随交接结算保存。以核对结算单为准。
      </small>
      <div data-drawer-footer className={formFooterClasses}>
        <Button type="submit" disabled={busy}>
          {busy ? '正在出账…' : '确认抄表并出账'}
        </Button>
      </div>
    </FormStack>
  );
}
