import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

/** 账期日对齐 UTC 零点 */
export const startOfDay = (date: Date | string) =>
  dayjs.utc(date).startOf('day');

/** 账期月份对齐当月 1 号 UTC 零点（水电读数按出账月归属的载体） */
export const startOfMonth = (date: Date | string) =>
  dayjs.utc(date).startOf('month');

/** 读数/出账日归属的月份键（当月 1 号 UTC 零点） */
export const monthOf = (date: Date | string): Date =>
  startOfMonth(date).toDate();

/** 月份回退 n 个月（仍为当月 1 号 UTC 零点） */
export const monthShift = (month: Date, n: number): Date =>
  startOfMonth(month).add(n, 'month').toDate();

/** 月份显示/比较键（YYYY-MM） */
export const monthKeyOf = (date: Date | string): string =>
  startOfMonth(date).format('YYYY-MM');

/** 'YYYY-MM' 字符串解析为当月 1 号 UTC 零点 */
export const parseMonthKey = (key: string): Date => monthOf(key);

/**
 * UTC 日历日键（YYYY-MM-DD），用于同日比较与幂等匹配。
 * 注意：仅适用于业务侧的 UTC 零点日期；数据库 date 列读回的是本地零点，
 * 还原日历日见各模块的 dbDateKey（按本地时区格式化），两者不可混用。
 */
export const dateKeyOf = (date: Date | string): string =>
  startOfDay(date).format('YYYY-MM-DD');

export const BUSINESS_TIME_ZONE = 'Asia/Shanghai';

/**
 * 按日筛选的半开区间 [起始日零点, 截止日次日零点)，用于含时间点列（如 paidAt）的日期范围过滤。
 * 起止均可缺省，缺省侧放开到无界。
 */
export const dayRangeOf = (
  from?: string,
  to?: string,
): { from: Date; to: Date } | undefined => {
  if (!from && !to) return undefined;
  return {
    from: startOfDay(from ?? '1970-01-01').toDate(),
    to: startOfDay(to ?? '9999-12-31')
      .add(1, 'day')
      .toDate(),
  };
};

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
