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

export const BUSINESS_TIME_ZONE = 'Asia/Shanghai';

/** 将时间点转换为上海业务日；仅当前时间使用，数据库 date 的日历值不平移。 */
export const businessToday = (instant: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);

/** 给账期算法使用的上海业务日载体（UTC 零点代表日历日期，不代表上海时间点）。 */
export const businessDateStart = (instant: Date = new Date()): Date =>
  new Date(`${businessToday(instant)}T00:00:00Z`);
