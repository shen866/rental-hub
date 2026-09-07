import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

/** 账期日对齐 UTC 零点 */
export const startOfDay = (date: Date | string) =>
  dayjs.utc(date).startOf('day');
