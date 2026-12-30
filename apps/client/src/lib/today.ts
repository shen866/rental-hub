const shanghaiDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 将接口返回的事件时间归入上海业务日。合同、账期等日历日直接使用原值。 */
export const businessDay = (instant: string) =>
  shanghaiDay.format(new Date(instant));

export const today = () => shanghaiDay.format(new Date());

export function monthLabel(period: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
    ? period.slice(0, 4) + '年' + Number(period.slice(5)) + '月'
    : '选择月份';
}

const shanghaiTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
export const businessTime = (instant: string) =>
  shanghaiTime.format(new Date(instant));
