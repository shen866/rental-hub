import dayjs from 'dayjs';

export function formatMoney(value?: number | null) {
  if (value === null) return '—';
  return `¥${(value ?? 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** 将后端 0~1 比例格式化为百分比。 */
export function formatPercent(value?: number | null) {
  const percent = (value ?? 0) * 100;
  return `${percent.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}%`;
}

export function formatDate(value?: string | null) {
  return value ? dayjs(value).format('YYYY-MM-DD') : '—';
}

export function formatDateTime(value?: string | null) {
  return value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—';
}

/** 将常见出账异常转换为可操作的处理说明，保留其他业务异常原文。 */
export function formatBillingFailureReason(error?: string | null) {
  const message = error?.trim();
  if (!message) return '任务未完成，可安全重试';
  const missingColumn = message.match(
    /column (?:[\w"]+\.)?([\w"]+) does not exist/i,
  );
  if (missingColumn) {
    const column = missingColumn[1].replaceAll('"', '');
    return `数据库结构未同步，缺少字段 ${column}。请执行数据库迁移后重试。`;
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
    timeZone: 'Asia/Shanghai',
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
