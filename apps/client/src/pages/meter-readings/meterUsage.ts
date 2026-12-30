export function reading(value: string) {
  const number = Number(value);
  return value !== '' &&
    Number.isFinite(number) &&
    number >= 0 &&
    Number(number.toFixed(2)) === number
    ? number
    : null;
}

/** 上期缺失或任一计量区间不合法时不展示用量。换表前后分段计算。 */
export function usage(
  previous: number | null,
  current: string,
  next: number | null,
  change?: { old: string; initial: string },
) {
  const value = reading(current);
  if (previous == null || value == null || (next != null && value > next))
    return null;
  if (!change)
    return value >= previous ? Number((value - previous).toFixed(2)) : null;
  const old = reading(change.old);
  const initial = reading(change.initial);
  if (old == null || old < previous || initial == null || value < initial)
    return null;
  return Number((old - previous + value - initial).toFixed(2));
}
