import type {
  CheckoutMeterBalanceDto,
  FinalMeterContextDto,
  SettleCheckoutDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import {
  DrawerFooter,
  Button,
  Card,
  Flex,
  FormStack,
  TextInput,
} from '../../components/ui';
import { money } from '../../lib/money';
import { read } from '../../lib/operations';

import { MeterFields, type MeterValues } from '../meter-readings/MeterFields';

type Reading = MeterValues & { reason: string };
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
  back,
  hidden,
  balance,
  allow,
  busy,
  next,
}: {
  back: () => void;
  hidden: boolean;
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
      hidden={hidden}
      step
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
              <small>
                上期 {m.previousValue ?? '—'} {unit} · {money(m.unitPrice)} /{' '}
                {unit}
              </small>
            </Flex>
            <MeterFields
              title={title}
              prefix={key}
              reading={r}
              allow={allow}
              previous={m.previousValue ?? 0}
              minimum={r.kind ? Number(r.initial) : (m.previousValue ?? 0)}
              update={(patch) =>
                update(patch.kind == null ? patch : { ...patch, initial: '0' })
              }
            />
            {r.kind && (
              <TextInput
                label="变更原因"
                required
                pattern=".*\S.*"
                name={key + 'Reason'}
                maxLength={500}
                value={r.reason}
                onChange={(e) => update({ reason: e.target.value })}
              />
            )}
            <Flex justify="space-between" wrap gap="sm" aria-live="polite">
              <small>
                {result ? '用量 ' + result.usage + ' ' + unit : '待核对用量'}
              </small>
              <strong>{result ? money(result.cents / 100) : '—'}</strong>
            </Flex>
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
      <DrawerFooter>
        <div className="tw:grid tw:grid-cols-[auto_1fr] tw:gap-sm">
          <Button appearance="soft" disabled={busy} onClick={back}>
            返回详情
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? '正在出账…' : '下一步 · 交接结算'}
          </Button>
        </div>
      </DrawerFooter>
    </FormStack>
  );
}
