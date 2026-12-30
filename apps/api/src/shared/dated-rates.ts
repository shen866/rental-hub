import { dateKeyOf } from '../common/utils/date.util';

/** 查找截至业务日已生效且明确约定了该字段的最新值。 */
export function datedTermOn<K extends string, T>(
  date: Date | string,
  key: K,
  original: T,
  changes: readonly ({ effectiveDate: string } & Partial<
    Record<K, NoInfer<T>>
  >)[],
): T {
  const day = dateKeyOf(date);
  const change = changes.findLast(
    (entry) => entry.effectiveDate <= day && entry[key] !== undefined,
  );
  const value = change?.[key];
  return value === undefined ? original : value;
}
