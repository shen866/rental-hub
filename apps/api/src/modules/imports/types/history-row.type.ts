/** 稳定的工作表名称与来源字段。所有日期保留日历日，不隐式推算历史事实。 */
export const LEASE_SHEET_NAME = '租约台账';
export const BILL_SHEET_NAME = '历史账单';
export const READING_SHEET_NAME = '抄表记录';
export interface HistoryLeaseRow {
  rentFrom?: string;
  waterBillingMode?: string;
  powerBillingMode?: string;
  waterFixedAmount?: number;
  powerFixedAmount?: number;
  waterBaselineDate?: string;
  powerBaselineDate?: string;
  rowNumber: number;
  apartmentName?: string;
  roomNo?: string;
  leaseRef?: string;
  tenantRef?: string;
  tenantName?: string;
  tenantPhone?: string;
  startDate?: string;
  endDate?: string;
  termType?: string;
  occupancy?: string;
  terminatedDate?: string;
  rentCycle?: string;
  rentAmount?: number;
  managementFee?: number;
  networkFee?: number;
  sanitationFee?: number;
  depositAmount?: number;
  depositPaid?: number;
  depositRefunded?: number;
  depositDeducted?: number;
  keyDepositAmount?: number;
  keyDepositPaid?: number;
  keyDepositRefunded?: number;
  keyDepositDeducted?: number;
  waterUnitPrice?: number;
  powerUnitPrice?: number;
  note?: string;
}
export interface HistoryBillRow {
  rowNumber: number;
  apartmentName?: string;
  leaseRef?: string;
  billRef?: string;
  billingDate?: string;
  dueDate?: string;
  periodStart?: string;
  periodEnd?: string;
  rentAmount?: number;
  waterAmount?: number;
  powerAmount?: number;
  feeAmount?: number;
  otherAmount?: number;
  totalAmount?: number;
  paidAmount?: number;
  reductionAmount?: number;
  note?: string;
}
export interface HistoryReadingRow {
  rowNumber: number;
  apartmentName?: string;
  roomNo?: string;
  leaseRef?: string;
  readingDate?: string;
  waterValue?: number;
  powerValue?: number;
  waterMeterCode?: string;
  powerMeterCode?: string;
  note?: string;
}
export interface HistoryParseResult {
  leases: HistoryLeaseRow[];
  bills: HistoryBillRow[];
  readings: HistoryReadingRow[];
}
export type HistoryImportData = HistoryParseResult;
export interface ImportOptions {
  sourceName: string;
  cutoffDate: string;
  mode: 'INITIAL' | 'SUPPLEMENT';
}
export interface HistoryValidationError {
  row: string;
  column?: string;
  message: string;
  /** 内部业务工作表名（租约台账/历史账单/抄表记录） */
  sheet?: string;
  /** 工作表内行号 */
  rowNumber?: number;
  /** 行字段名（列定义中的 field），已知列时填充 */
  field?: string;
  /** 错误类型（日期/金额/选项/必填缺失/关联/其他），供错误工作台筛选 */
  category?: string;
  /** 行级上下文，便于按编号/房间/租客筛选 */
  leaseRef?: string;
  roomNo?: string;
  tenantName?: string;
}

/** 在线修正覆盖层单元：解析后按 sheetName + rowNumber + field 覆盖行字段值（含 null） */
export interface RowCorrection {
  sheetName: string;
  rowNumber: number;
  field: string;
  value: unknown;
}
