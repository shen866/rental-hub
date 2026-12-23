import type {
  UtilityMeterDto,
  DialSnapshot,
  DialDto,
} from '@rental-hub/api-client';
import type { MeterValues } from '../meter-readings/MeterFields';

export type Draft = MeterValues & { price: string };
export function draft(row?: DialSnapshot, correct = false): Draft {
  const t = correct ? row?.transition : undefined;
  return {
    value: correct ? String(row?.value ?? '') : '',
    price: String(row?.price ?? ''),
    kind: t?.kind ?? '',
    old: String(t?.oldFinalValue ?? ''),
    initial: String(t?.newInitialValue ?? ''),
  };
}

/** 将两种衔接模式与普通表盘值转换成接口输入。 */
export function dial(d: Draft, reason: string, initial: boolean): DialDto {
  return {
    value: Number(d.value),
    price: initial ? undefined : Number(d.price),
    transition: !d.kind
      ? undefined
      : {
          kind: d.kind,
          oldFinalValue: Number(d.old),
          newInitialValue: d.kind === 'RESET' ? 0 : Number(d.initial),
          reason,
        },
  };
}
export function estimateDials(
  values: Record<'water' | 'power', Draft>,
  base: UtilityMeterDto['base'],
  last: UtilityMeterDto['records'][number] | undefined,
  correct: boolean,
  reason: string,
) {
  const initial = !base;
  const types = ['water', 'power'] as const;
  const rows = types.map((key) => {
    const d = values[key];
    const start =
      (correct ? last?.[key].start : last?.[key].value) ?? base?.[key] ?? 0;
    const t = dial(d, reason, initial).transition;
    const usage =
      Number(d.value) - start + (t ? t.oldFinalValue - t.newInitialValue : 0);
    const invalid =
      !initial &&
      !!d.value &&
      (t
        ? t.oldFinalValue < start || Number(d.value) < t.newInitialValue
        : usage < 0);
    const cost = Math.round(Math.round(usage * 100) * Number(d.price)) / 100;
    return { key, d, start, invalid, usage, cost };
  });
  const estimate = rows.reduce((s, r) => s + r.cost, 0);
  const ready = rows.every((r) => r.d.value && r.d.price && !r.invalid);
  return { rows, estimate, ready };
}
