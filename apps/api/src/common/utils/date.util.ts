import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

/** 账期日对齐 UTC 零点 */
export const startOfDay = (date: Date | string) =>
  dayjs.utc(date).startOf('day');

/**
 * UTC 日历日键（YYYY-MM-DD），用于同日比较与幂等匹配。
 * 注意：仅适用于业务侧的 UTC 零点日期；数据库 date 列读回的是本地零点，
 * 还原日历日见各模块的 dbDateKey（按本地时区格式化），两者不可混用。
 */
export const dateKeyOf = (date: Date | string): string =>
  startOfDay(date).format('YYYY-MM-DD');
