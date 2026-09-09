import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

/**
 * 账期/租期日统一对齐 UTC 零点。
 * 全仓库的日期口径（账单出账日、租约起止日、读数日期）都以此为唯一归一化入口，
 * 避免各模块本地重写导致口径漂移。
 */
export const startOfUtcDay = (date: Date | string) =>
  dayjs.utc(date).startOf('day');

/**
 * UTC 日历日键（YYYY-MM-DD），用于同日比较与幂等匹配。
 * 注意：仅适用于业务侧的 UTC 零点日期；数据库 date 列读回的是本地零点，
 * 还原日历日见各模块的 dbDateKey（按本地时区格式化），两者不可混用。
 */
export const dateKeyOf = (date: Date | string): string =>
  startOfUtcDay(date).format('YYYY-MM-DD');
