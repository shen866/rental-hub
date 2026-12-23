import type {
  FinalMeterContextDto,
  SettleCheckoutDto,
} from '@rental-hub/api-client';
import type { MeterValues } from '../meter-readings/MeterFields';

export type Reading = MeterValues & { reason: string };
export const blank: Reading = {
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
export function transition(r: Reading) {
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
export function preview(m: FinalMeterContextDto, r: Reading) {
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
