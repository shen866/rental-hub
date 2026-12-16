import dayjs from 'dayjs';

export const BUSINESS_TIME_ZONE = 'Asia/Shanghai';
const timestampFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** 仅用于展示，保留区号、尾号及旧账号原文。 */
export function maskPhone(value?: string | null) {
  return (value ?? '').replace(
    /^(\s*(?:\+?86[ -]?)?1[3-9]\d)[ -]?\d{4}[ -]?(\d{4}\s*)$/,
    '$1****$2',
  );
}

export function formatMoney(value?: number | null) {
  if (value == null) return '—';
  return `¥${value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** 将后端 0~1 比例格式化为百分比。 */
export function formatPercent(value?: number | null) {
  if (value == null) return '—';
  const percent = value * 100;
  return `${percent.toLocaleString('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

export function formatDate(value?: string | null) {
  return value ? dayjs(value).format('YYYY-MM-DD') : '—';
}

export function formatDateTime(value?: string | null) {
  if (!value) return '—';
  const date = dayjs(value);
  if (!date.isValid()) return '—';
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)
    ? timestampFormat.format(date.toDate())
    : date.format('YYYY-MM-DD HH:mm');
}

/** 将常见出账异常转换为可操作的处理说明，保留其他业务异常原文。 */
export function formatBillingFailureReason(error?: string | null) {
  const message = error?.trim();
  if (!message) return '任务未完成，可安全重试';
  if (/column .* does not exist/i.test(message)) {
    return '系统配置尚未同步，请联系管理员后重试。';
  }
  return message;
}

export function currentMonth() {
  return dayjs().format('YYYY-MM');
}

export function today() {
  return dayjs().format('YYYY-MM-DD');
}

export function businessToday() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts();
  const dateParts = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
}

export function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请稍后重试';
}
