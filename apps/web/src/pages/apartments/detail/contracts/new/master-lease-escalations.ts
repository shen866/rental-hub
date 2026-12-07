import type { EscalationStepDto } from '@rental-hub/api-client';
import type { EscalationRow } from './MasterLeaseEscalationFields';

export function toEscalationSteps(
  rows: EscalationRow[] = [],
): EscalationStepDto[] {
  return rows.map((row) => ({
    startCycle: Number(row.cycle),
    type: row.type,
    value: row.type === 'RATE' ? Number(row.amount) / 100 : Number(row.amount),
  }));
}

/** 报告首个未填完整的递增档位。 */
export function validateEscalations(_: unknown, rows: EscalationRow[] = []) {
  for (const [index, row] of rows.entries()) {
    if (!Number.isSafeInteger(Number(row.cycle)) || Number(row.cycle) < 1)
      return Promise.reject(
        new Error(`档位 ${index + 1} 的起始期数须为正整数`),
      );
    if (
      !/^\d+(?:\.\d+)?$/.test(row.amount) ||
      !Number.isFinite(Number(row.amount))
    )
      return Promise.reject(
        new Error(`请为档位 ${index + 1} 填写有效的非负递增数值`),
      );
  }
  return Promise.resolve();
}
