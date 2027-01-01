import type {
  MeterReadingTaskDto,
  MeterTransitionDto,
} from '@rental-hub/api-client';
import { read } from '@rental-hub/frontend/read';

/** 换表和回零必须同时保留前表终值与后表底数。 */
function transition(form: FormData, prefix: string) {
  const kind = read(form, prefix + 'kind') as MeterTransitionDto['kind'];
  return kind
    ? {
        kind,
        oldFinalValue: Number(read(form, prefix + 'old')),
        newInitialValue: Number(read(form, prefix + 'new')),
        reason: read(form, prefix + 'reason'),
      }
    : undefined;
}

type Task = MeterReadingTaskDto;
function value(form: FormData, name: string) {
  const text = read(form, name);
  return text ? Number(text) : undefined;
}

/** 从提交时的表单快照读取对应月份水电数据。 */
export function toBatchReading(
  form: FormData,
  { taskId, roomId, leaseId, month }: Task,
) {
  return {
    roomId,
    leaseId,
    month,
    waterValue: value(form, taskId + 'w'),
    powerValue: value(form, taskId + 'p'),
    waterTransition: transition(form, taskId + 'w'),
    powerTransition: transition(form, taskId + 'p'),
  };
}
/**
 * 同批补录连续月份时，上一期尚未落库，使用本表单中的示数。
 * 只关联同公寓同租约的上一期，已登记读数优先。
 */
export function linkReadings(rows: Task[]) {
  const keys = new Map(
    rows.map((t) => [[t.apartmentId, t.leaseId, t.month].join('/'), t.taskId]),
  );
  const links = new Map<string, string>();
  for (const t of rows) {
    for (const [suffix, month, value] of [
      ['w', t.previousWaterMonth, t.previousWaterValue],
      ['p', t.previousPowerMonth, t.previousPowerValue],
    ] as const) {
      if (!month || value != null) continue;
      const prior = keys.get([t.apartmentId, t.leaseId, month].join('/'));
      if (prior) links.set(t.taskId + suffix, prior + suffix);
    }
  }
  return links;
}
