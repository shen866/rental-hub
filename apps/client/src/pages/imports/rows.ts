import type { MigrationSheetKey as Sheet } from '@rental-hub/api-client';
export type BatchRow = Record<string, unknown> & { rowNumber: number };

export function getSheetRows(rows: unknown, sheet: Sheet): BatchRow[] {
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return [];
  const value = (rows as Record<string, unknown>)[sheet];
  if (!Array.isArray(value)) return [];
  return value.filter(
    (row): row is BatchRow =>
      Boolean(row) &&
      typeof row === 'object' &&
      Number.isFinite((row as BatchRow).rowNumber),
  );
}

export function rowValues(row: BatchRow): Record<string, unknown> {
  const nested = row.values ?? row.data ?? row;
  if (!nested || typeof nested !== 'object' || Array.isArray(nested)) return {};
  return nested as Record<string, unknown>;
}

export function cell(value: unknown) {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : '';
}
