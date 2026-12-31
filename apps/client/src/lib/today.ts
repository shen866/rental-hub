export { today, businessDay, businessTime } from '@rental-hub/ui/calendar';

export function monthLabel(period: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
    ? period.slice(0, 4) + '年' + Number(period.slice(5)) + '月'
    : '选择月份';
}
