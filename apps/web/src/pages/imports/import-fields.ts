/** 行字段展示与编辑共用元数据：与后端模板列保持一致 */
export interface ImportFieldDef {
  field: string;
  label: string;
  kind: 'text' | 'number' | 'date';
  required?: boolean;
}

/** 合并迁入批次的工作表键：与后端行端点路由（rows/:sheet）一致 */
export type MigrationSheetKey = 'apartments' | 'leases';

/** 「公寓台账」工作表列定义（顺序即模板列顺序）：首列为公寓编号，批内唯一 */
export const APARTMENT_SHEET_FIELDS: ImportFieldDef[] = [
  { field: 'apartmentCode', label: '公寓编号', kind: 'text', required: true },
  { field: 'apartmentName', label: '公寓名称', kind: 'text', required: true },
  { field: 'address', label: '公寓地址', kind: 'text' },
  { field: 'landlordName', label: '房东姓名', kind: 'text', required: true },
  { field: 'landlordPhone', label: '房东手机号', kind: 'text' },
  { field: 'startDate', label: '合同开始日期', kind: 'date', required: true },
  { field: 'endDate', label: '合同结束日期', kind: 'date', required: true },
  { field: 'rentAmount', label: '整租租金', kind: 'number', required: true },
  { field: 'rentCycle', label: '付款周期', kind: 'text' },
  { field: 'rentStartDate', label: '起收租日期', kind: 'date' },
  { field: 'depositAmount', label: '付房东押金', kind: 'number' },
  { field: 'utilityBillingMode', label: '水电结算方式', kind: 'text' },
  { field: 'waterUnitPrice', label: '总表水费单价', kind: 'number' },
  { field: 'powerUnitPrice', label: '总表电费单价', kind: 'number' },
  { field: 'waterBaseline', label: '总表水表读数', kind: 'number' },
  { field: 'powerBaseline', label: '总表电表读数', kind: 'number' },
  { field: 'note', label: '备注', kind: 'text' },
];

/** 「租约台账」工作表列定义（顺序即模板列顺序）：按「公寓编号 + 房间号」关联公寓 */
export const LEASE_SHEET_FIELDS: ImportFieldDef[] = [
  { field: 'leaseRef', label: '租约编号', kind: 'text' },
  { field: 'apartmentCode', label: '公寓编号', kind: 'text', required: true },
  { field: 'roomNo', label: '房间号', kind: 'text', required: true },
  { field: 'tenantName', label: '租客姓名', kind: 'text' },
  { field: 'tenantPhone', label: '租客手机号', kind: 'text' },
  { field: 'startDate', label: '租约开始日期', kind: 'date', required: true },
  { field: 'endDate', label: '租约结束日期', kind: 'date' },
  { field: 'rentAmount', label: '租金', kind: 'number', required: true },
  { field: 'managementFee', label: '管理费', kind: 'number' },
  { field: 'networkFee', label: '网费', kind: 'number' },
  { field: 'sanitationFee', label: '卫生费', kind: 'number' },
  { field: 'depositAmount', label: '押金', kind: 'number' },
  { field: 'keyDepositAmount', label: '钥匙押金', kind: 'number' },
  {
    field: 'waterUnitPrice',
    label: '水费单价',
    kind: 'number',
    required: true,
  },
  {
    field: 'powerUnitPrice',
    label: '电费单价',
    kind: 'number',
    required: true,
  },
  {
    field: 'waterBaseline',
    label: '水表上期读数',
    kind: 'number',
    required: true,
  },
  {
    field: 'powerBaseline',
    label: '电表上期读数',
    kind: 'number',
    required: true,
  },
  { field: 'note', label: '备注', kind: 'text' },
];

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
