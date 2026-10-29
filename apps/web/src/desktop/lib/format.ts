import dayjs from 'dayjs';

/** 金额格式化：1,234.50（后端金额均为 number，单位元） */
export function formatAmount(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '-';
  }
  return value.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** 日期格式化：YYYY-MM-DD */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) {
    return '-';
  }
  return dayjs(value).format('YYYY-MM-DD');
}

/** 月份格式化：YYYY-MM */
export function formatMonth(value: string | Date | null | undefined): string {
  if (!value) {
    return '-';
  }
  return dayjs(value).format('YYYY-MM');
}

/** 日期时间格式化：YYYY-MM-DD HH:mm */
export function formatDateTime(
  value: string | Date | null | undefined,
): string {
  if (!value) {
    return '-';
  }
  return dayjs(value).format('YYYY-MM-DD HH:mm');
}

/** 百分比格式化：85.3%（入参为 0-1 或 0-100 时需调用方注意，这里按 0-1 处理） */
export function formatPercent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || Number.isNaN(ratio)) {
    return '-';
  }
  return `${(ratio * 100).toFixed(1)}%`;
}
