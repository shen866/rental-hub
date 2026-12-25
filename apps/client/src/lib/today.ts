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
