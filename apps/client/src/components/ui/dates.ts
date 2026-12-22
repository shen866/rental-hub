export const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
export const clamp = (v: string, min: string, max: string) =>
  v < min ? min : v > max ? max : v;
export function shiftDay(date: string, days: number) {
  const d = new Date(date + 'T00:00:00Z');
  return iso(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days);
}
export type Props = {
  presets?: readonly string[];
  disabled?: boolean;
  label: string;
  value: string;
  today: string;
  min?: string;
  max?: string;
  withTime?: boolean;
  onChange: (value: string) => void;
};
