import {
  BILL_COLUMNS,
  LEASE_COLUMNS,
  READING_COLUMNS,
  type ColumnDescriptor,
} from '../parsers/history-excel.parser';

/** 错误类型分类，供错误工作台按类型筛选（§14.4） */
export const ERROR_CATEGORIES = [
  '日期',
  '金额',
  '选项',
  '必填缺失',
  '关联',
  '其他',
] as const;

/** 枚举类字段：取值必须是固定选项之一 */
const ENUM_FIELDS = new Set([
  'termType',
  'occupancy',
  'rentCycle',
  'waterBillingMode',
  'powerBillingMode',
]);

const COLUMNS_BY_FIELD = new Map<string, ColumnDescriptor>(
  [...LEASE_COLUMNS, ...BILL_COLUMNS, ...READING_COLUMNS].map((column) => [
    column.field,
    column,
  ]),
);

/**
 * 按字段类型与消息推导错误类型：
 * 日期列 → 日期；数值列 → 金额；枚举类字段 → 选项；
 * 消息含「必填」→ 必填缺失；含「编号/关联/不存在/不匹配/冲突」→ 关联；其余 → 其他。
 */
export function errorCategoryOf(
  message: string,
  field?: string,
): (typeof ERROR_CATEGORIES)[number] {
  const column = field ? COLUMNS_BY_FIELD.get(field) : undefined;
  if (column?.date) return '日期';
  if (column?.numeric) return '金额';
  if (field && ENUM_FIELDS.has(field)) return '选项';
  if (message.includes('必填')) return '必填缺失';
  if (/编号|关联|不存在|不匹配|冲突/.test(message)) return '关联';
  return '其他';
}
