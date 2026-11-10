import dayjs from 'dayjs';

export function formatMoney(value?: number | null) {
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

export function currentMonth() {
  return dayjs().format('YYYY-MM');
}

export function today() {
  return dayjs().format('YYYY-MM-DD');
}

export function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请稍后重试';
}
