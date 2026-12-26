export const reminderDays = 30;
const millisecondsPerDay = 86_400_000;

/** 拿房合同按上海业务日比较，到期当天仍在合同期内。 */
export function contractExpiry(endDate: string | undefined, day: string) {
  if (!endDate) return;
  const days =
    (Date.parse(endDate.slice(0, 10)) - Date.parse(day)) / millisecondsPerDay;
  if (days < 0) return '已过期';
  if (days === 0) return '今天到期';
  if (days <= reminderDays) return days + ' 天后到期';
}
