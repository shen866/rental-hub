import type { MigrationSheetKey } from './migration-sheet.type';

/** 历史租约迁入（合并迁入的租约台账工作表）：按批次导入。所有日期保留日历日，不隐式推算历史事实。 */

/** 模板唯一的工作表名，识别与报错文案共用 */
export const LEASE_SHEET_NAME = '租约台账';

/** 单批最多租约行数，与模板说明一致 */
export const MAX_IMPORT_ROWS = 1000;

/** 列描述：Excel 表头 → 行字段（顺序即模板列顺序）；field 为各迁入类型自己的行字段名 */
export interface ImportColumnDescriptor {
  header: string;
  field: string;
  numeric?: boolean;
  date?: boolean;
  required?: boolean;
  systemManaged?: boolean;
  requiredForDirection?: '应收' | '应付';
  note?: string;
}

/** 行字段取值类型：字符串字段 / 数字字段，解析后统一为这两种 */
export interface ImportBatchRowFields {
  leaseRef: string;
  newLeaseRef: string;
  monthlyFees: { name: string; amount: number }[];
  additionalFees: string;
  serviceAgreements: string;
  handoverState: string;
  sourceTenantId: string;
  settledStatus: string;
  transferPlan: string;
  checkoutPlan: string;
  autoRenew: string;
  rentCycle: string;
  /** 公寓编号：优先匹配同文件公寓台账行，其次数据库 apartments.code */
  apartmentCode: string;
  roomNo: string;
  tenantName: string;
  tenantPhone: string;
  emergencyContact: string;
  startDate: string;
  endDate: string;
  settledThroughMonth: string;
  nextBillingDate: string;
  rentAmount: number;
  paymentDay: number;
  monthlyManagementFee: number;
  managementFee: number;
  monthlyNetworkFee: number;
  networkFee: number;
  networkPrepaidThrough: string;
  networkStopDate: string;
  monthlySanitationFee: number;
  sanitationFee: number;
  depositAmount: number;
  depositPaidAmount: number;
  keyDepositAmount: number;
  keyDepositPaidAmount: number;
  keyHolding: number;
  waterUnitPrice: number;
  powerUnitPrice: number;
  waterBaseline: number;
  powerBaseline: number;
}

export type ImportBatchRowField = keyof ImportBatchRowFields;

/** 批次中的一行租约资料；字段缺省表示 Excel 单元格留空 */
export type ImportBatchRow = {
  rowNumber: number;
} & Partial<ImportBatchRowFields>;

/** 行级校验错误：定位到行 + 可选字段（各迁入类型的列字段名），供在线编辑逐字段标红；sheet 定位合并批次中的工作表 */
export interface ImportRowError {
  rowNumber: number;
  field?: string;
  sheet?: MigrationSheetKey;
  message: string;
}

/** 行级提示：不影响提交，供用户核对自动规则的处理结果；sheet 定位合并批次中的工作表 */
export interface ImportRowWarning {
  rowNumber: number;
  field?: string;
  sheet?: MigrationSheetKey;
  message: string;
}

/** 提交迁入后每行的落地结果 */
export interface ImportRowOutcome {
  rowNumber: number;
  /** 系统生成或命中的租约编号 */
  leaseRef: string;
  leaseId: string;
  action: 'CREATED' | 'UPDATED' | 'UNCHANGED';
}
