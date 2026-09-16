import type { ImportBatchRowsItem } from '@rental-hub/api-client';

/** 行字段展示与编辑共用元数据：与后端模板列保持一致 */
export interface ImportFieldDef {
  field: string;
  label: string;
  kind: 'text' | 'number' | 'date';
  required?: boolean;
}

/** 模板列定义（顺序即表格列顺序） */
export const IMPORT_FIELDS: ImportFieldDef[] = [
  { field: 'leaseRef', label: '租约编号', kind: 'text' },
  { field: 'apartmentName', label: '公寓名称', kind: 'text', required: true },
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
  { field: 'waterUnitPrice', label: '水费单价', kind: 'number' },
  { field: 'powerUnitPrice', label: '电费单价', kind: 'number' },
  { field: 'waterBaseline', label: '水表上期读数', kind: 'number' },
  { field: 'powerBaseline', label: '电表上期读数', kind: 'number' },
  { field: 'note', label: '备注', kind: 'text' },
];

/** 行数据：字段值统一为字符串 / 数字 */
export type ImportRowValues = Record<string, string | number | undefined>;

/** 批次行（生成类型是宽松的 Record），按字段元数据取值 */
export const rowValue = (
  row: ImportBatchRowsItem,
  field: string,
): string | number | undefined => {
  const value = row[field];
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return value.trim() === '' ? undefined : value;
  return undefined;
};

/** 行内错误定位：field → 消息列表 */
export const errorsByField = (
  errors: readonly unknown[] | null | undefined,
  rowNumber: number,
): Map<string, string[]> => {
  const map = new Map<string, string[]>();
  for (const error of (errors ?? []) as {
    rowNumber: number;
    field?: string;
    message: string;
  }[]) {
    if (error.rowNumber !== rowNumber || !error.field) continue;
    const list = map.get(error.field) ?? [];
    list.push(error.message);
    map.set(error.field, list);
  }
  return map;
};

/** 行级错误（无字段定位）：提交前整体展示 */
export const rowErrors = (
  errors: readonly unknown[] | null | undefined,
  rowNumber: number,
): string[] =>
  (
    (errors ?? []) as {
      rowNumber: number;
      field?: string;
      message: string;
    }[]
  )
    .filter((error) => error.rowNumber === rowNumber)
    .map((error) =>
      error.field
        ? `${IMPORT_FIELDS.find((item) => item.field === error.field)?.label ?? error.field}：${error.message}`
        : error.message,
    );
