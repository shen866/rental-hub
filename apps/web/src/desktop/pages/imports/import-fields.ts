import type { ImportFieldDef, MigrationSheetKey } from '@rental-hub/api-client';
export type { ImportFieldDef, MigrationSheetKey } from '@rental-hub/api-client';

/** 行数据：字段值统一为字符串 / 数字 */
export type ImportRowValues = Record<string, string | number | undefined>;

/** 批次行（生成类型是宽松的 Record 联合），统一视为带行号的键值行 */
export type ImportBatchRowItem = Record<string, unknown>;

/** 批次行号（行数据来源于 Excel，行号一定存在） */
export const rowNumberOf = (row: ImportBatchRowItem): number =>
  row.rowNumber as number;

/** 批次上的行数组 / 结果数组：生成类型为宽松 Record，运行时均为数组或空 */
export const batchRowItems = (value: unknown): ImportBatchRowItem[] =>
  Array.isArray(value) ? (value as ImportBatchRowItem[]) : [];

/** 双工作表批次的行/结果结构：{ apartments: [...], leases: [...] }（生成类型为宽松 Record） */
const sheetItems = (value: unknown, sheet: MigrationSheetKey) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? batchRowItems((value as Record<string, unknown>)[sheet])
    : [];

/** 取指定工作表的批次行 */
export const sheetRowItems = (
  rows: unknown,
  sheet: MigrationSheetKey,
): ImportBatchRowItem[] => sheetItems(rows, sheet);

/** 取指定工作表的逐行落地结果 */
export const sheetResultItems = (
  result: unknown,
  sheet: MigrationSheetKey,
): ImportBatchRowItem[] => sheetItems(result, sheet);

/** 批次行（生成类型是宽松的 Record），按字段元数据取值 */
export const rowValue = (
  row: ImportBatchRowItem,
  field: string,
): string | number | undefined => {
  const value = row[field];
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return value.trim() === '' ? undefined : value;
  return undefined;
};

/** 校验错误 / 提示定位：行号 + 可选字段 + 可选工作表（旧批次无 sheet 字段，视为当前工作表） */
interface RowMessageItem {
  rowNumber: number;
  field?: string;
  sheet?: string;
  message: string;
}

/** 按工作表 + 行号筛选行级消息（sheet 缺省的旧数据归入当前工作表） */
const sheetRowMessages = (
  items: readonly unknown[] | null | undefined,
  sheet: MigrationSheetKey,
  rowNumber: number,
): RowMessageItem[] =>
  ((items ?? []) as RowMessageItem[]).filter(
    (item) => item.rowNumber === rowNumber && (item.sheet ?? sheet) === sheet,
  );

/** 行级错误：带字段定位的展示为「字段名：消息」，字段名按该工作表的字段元数据翻译 */
export const rowErrors = (
  errors: readonly unknown[] | null | undefined,
  sheet: MigrationSheetKey,
  rowNumber: number,
  fields: ImportFieldDef[],
): string[] =>
  sheetRowMessages(errors, sheet, rowNumber).map((error) =>
    error.field
      ? `${fields.find((item) => item.field === error.field)?.label ?? error.field}：${error.message}`
      : error.message,
  );

/** 行级提示（占位租客、转不定期租约等额外处理）：仅消息本身 */
export const rowWarnings = (
  warnings: readonly unknown[] | null | undefined,
  sheet: MigrationSheetKey,
  rowNumber: number,
): string[] =>
  sheetRowMessages(warnings, sheet, rowNumber).map((item) => item.message);
