/** 模板与错误提示共用的日期格式说明（改文案时须同步 history-excel.parser 的解析规则） */
export const DATE_FORMAT_HINT = 'YYYY-MM-DD、YYYY/MM/DD、YYYY年M月D日';

/** 租约台账 Sheet 名 */
export const LEASE_SHEET_NAME = '租约台账';

/** 抄表记录 Sheet 名 */
export const READING_SHEET_NAME = '抄表记录';

/** 租约台账 Excel 行原始数据 */
export interface HistoryLeaseRow {
  /** 行号（Sheet 内，从 1 开始，含标题行） */
  rowNumber: number;

  /** 公寓名称 */
  apartmentName?: string;

  /** 房间号 */
  roomNo?: string;

  /** 租客姓名（可选，缺失时自动生成占位租客） */
  tenantName?: string;

  /** 租客手机号（可选，缺失时自动生成占位租客） */
  tenantPhone?: string;

  /** 租约开始日期（YYYY-MM-DD） */
  startDate?: string;

  /** 租约结束日期（YYYY-MM-DD，可空，默认开始日期 + 6 个月） */
  endDate?: string;

  /** 租金（每期） */
  rentAmount?: number;

  /** 管理费（每期） */
  managementFee?: number;

  /** 网费（每期） */
  networkFee?: number;

  /** 卫生费（每期） */
  sanitationFee?: number;

  /** 押金 */
  depositAmount?: number;

  /** 钥匙押金 */
  keyDepositAmount?: number;

  /** 水费单价（默认 1） */
  waterUnitPrice?: number;

  /** 电费单价（默认 1） */
  powerUnitPrice?: number;

  /** 备注 */
  note?: string;
}

/** 抄表记录 Excel 行原始数据 */
export interface HistoryReadingRow {
  /** 行号（Sheet 内，从 1 开始，含标题行） */
  rowNumber: number;

  /** 公寓名称 */
  apartmentName?: string;

  /** 房间号 */
  roomNo?: string;

  /** 抄表日期（YYYY-MM-DD） */
  readingDate?: string;

  /** 水表读数 */
  waterValue?: number;

  /** 电表读数 */
  powerValue?: number;

  /** 备注 */
  note?: string;
}

/** 双 Sheet 解析结果 */
export interface HistoryParseResult {
  leases: HistoryLeaseRow[];
  readings: HistoryReadingRow[];
}

/** 校验后的租约命令（日期已解析为 UTC 零点，同房间重叠区间已按提前退租裁剪） */
export interface HistoryLeaseCommand {
  rowNumber: number;
  apartmentName: string;
  roomNo: string;
  tenantName?: string;
  tenantPhone?: string;
  startDate: Date;
  endDate: Date;
  rentAmount: number;
  managementFee: number;
  networkFee: number;
  sanitationFee: number;
  depositAmount: number;
  keyDepositAmount: number;
  waterUnitPrice: number;
  powerUnitPrice: number;
  note?: string;
}

/** 校验后的抄表命令 */
export interface HistoryReadingCommand {
  rowNumber: number;
  apartmentName: string;
  roomNo: string;
  readingDate: Date;
  waterValue?: number;
  powerValue?: number;
  note?: string;
}

/** 校验通过后的完整导入数据 */
export interface HistoryImportData {
  leases: HistoryLeaseCommand[];
  readings: HistoryReadingCommand[];
}
