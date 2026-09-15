import type { ImportHistoryErrorDto } from '@rental-hub/api-client';

/** 历史导入工作表的列元数据（在线修正面板按此渲染控件） */
export interface ImportColumnMeta {
  header: string;
  field: string;
  numeric?: boolean;
  date?: boolean;
}

/** 业务工作表名，与后端 history-row.type.ts 的 SHEET 常量一致 */
export const HISTORY_SHEETS = ['租约台账', '历史账单', '抄表记录'] as const;

/**
 * 三张业务表的列清单：field/header 与 date/numeric 标记
 * 必须与 apps/api/src/modules/imports/parsers/history-excel.parser.ts 中的
 * LEASE_COLUMNS / BILL_COLUMNS / READING_COLUMNS 保持一致。
 */
export const SHEET_COLUMN_META: Record<string, ImportColumnMeta[]> = {
  租约台账: [
    { header: '租约编号', field: 'leaseRef' },
    { header: '租客编号', field: 'tenantRef' },
    { header: '期限类型', field: 'termType' },
    { header: '居住情况', field: 'occupancy' },
    { header: '实际退租日期', field: 'terminatedDate', date: true },
    { header: '付款周期', field: 'rentCycle' },
    { header: '押金已收', field: 'depositPaid', numeric: true },
    { header: '押金已退', field: 'depositRefunded', numeric: true },
    { header: '押金已抵扣', field: 'depositDeducted', numeric: true },
    { header: '钥匙押金已收', field: 'keyDepositPaid', numeric: true },
    { header: '钥匙押金已退', field: 'keyDepositRefunded', numeric: true },
    { header: '钥匙押金已抵扣', field: 'keyDepositDeducted', numeric: true },
    { header: '公寓名称', field: 'apartmentName' },
    { header: '房间号', field: 'roomNo' },
    { header: '租客姓名', field: 'tenantName' },
    { header: '租客手机号', field: 'tenantPhone' },
    { header: '租约开始日期', field: 'startDate', date: true },
    { header: '租约结束日期', field: 'endDate', date: true },
    { header: '租金', field: 'rentAmount', numeric: true },
    { header: '管理费', field: 'managementFee', numeric: true },
    { header: '网费', field: 'networkFee', numeric: true },
    { header: '卫生费', field: 'sanitationFee', numeric: true },
    { header: '押金', field: 'depositAmount', numeric: true },
    { header: '钥匙押金', field: 'keyDepositAmount', numeric: true },
    { header: '水费单价', field: 'waterUnitPrice', numeric: true },
    { header: '电费单价', field: 'powerUnitPrice', numeric: true },
    { header: '首个新租金账期', field: 'rentFrom', date: true },
    { header: '水费计费方式', field: 'waterBillingMode' },
    { header: '电费计费方式', field: 'powerBillingMode' },
    { header: '每期固定水费', field: 'waterFixedAmount', numeric: true },
    { header: '每期固定电费', field: 'powerFixedAmount', numeric: true },
    { header: '水表已结算基准日期', field: 'waterBaselineDate', date: true },
    { header: '电表已结算基准日期', field: 'powerBaselineDate', date: true },
    { header: '备注', field: 'note' },
  ],
  历史账单: [
    { header: '公寓名称', field: 'apartmentName' },
    { header: '租约编号', field: 'leaseRef' },
    { header: '账单编号', field: 'billRef' },
    { header: '出账日期', field: 'billingDate', date: true },
    { header: '应付日期', field: 'dueDate', date: true },
    { header: '费用开始日期', field: 'periodStart', date: true },
    { header: '费用结束日期', field: 'periodEnd', date: true },
    { header: '租金', field: 'rentAmount', numeric: true },
    { header: '水费', field: 'waterAmount', numeric: true },
    { header: '电费', field: 'powerAmount', numeric: true },
    { header: '管理及其他固定费', field: 'feeAmount', numeric: true },
    { header: '其他费', field: 'otherAmount', numeric: true },
    { header: '原应收合计', field: 'totalAmount', numeric: true },
    { header: '累计已收', field: 'paidAmount', numeric: true },
    { header: '减免金额', field: 'reductionAmount', numeric: true },
    { header: '备注', field: 'note' },
  ],
  抄表记录: [
    { header: '租约编号', field: 'leaseRef' },
    { header: '水表编号', field: 'waterMeterCode' },
    { header: '电表编号', field: 'powerMeterCode' },
    { header: '公寓名称', field: 'apartmentName' },
    { header: '房间号', field: 'roomNo' },
    { header: '抄表日期', field: 'readingDate', date: true },
    { header: '水表读数', field: 'waterValue', numeric: true },
    { header: '电表读数', field: 'powerValue', numeric: true },
    { header: '备注', field: 'note' },
  ],
};

/**
 * 运行时错误带结构化字段（后端 HistoryValidationError），
 * 契约 DTO 尚未暴露（openapi.json 中只有 row/column/message），
 * 这里以后端实际返回为准扩展可选字段。
 */
export type StructuredImportError = ImportHistoryErrorDto & {
  sheet?: string;
  rowNumber?: number;
  field?: string;
  category?: string;
  leaseRef?: string;
  roomNo?: string;
  tenantName?: string;
};

/** 错误缺省类型（与后端 ERROR_CATEGORIES 的兜底值一致） */
export const FALLBACK_CATEGORY = '其他';

/** 各错误类型的 Tag 颜色 */
export const CATEGORY_TAG_COLORS: Record<string, string> = {
  日期: 'blue',
  金额: 'orange',
  选项: 'purple',
  必填缺失: 'red',
  关联: 'volcano',
};
