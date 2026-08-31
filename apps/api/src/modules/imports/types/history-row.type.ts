/** 月度台账 Excel 行原始数据 */
export interface HistoryRow {
  /** 行号（从 1 开始，含标题行） */
  rowNumber: number;

  /** 公寓名称 */
  apartmentName?: string;

  /** 房间号 */
  roomNo?: string;

  /** 租客姓名 */
  tenantName?: string;

  /** 租客手机号 */
  tenantPhone?: string;

  /** 账单年月（YYYY-MM） */
  billingMonth?: string;

  /** 租约开始日期（YYYY-MM-DD） */
  leaseStartDate?: string;

  /** 租约结束日期（YYYY-MM-DD） */
  leaseEndDate?: string;

  /** 租金 */
  rentAmount?: number;

  /** 水费上期读数 */
  waterPreviousReading?: number;

  /** 水费本期读数 */
  waterCurrentReading?: number;

  /** 水费单价 */
  waterUnitPrice?: number;

  /** 水费金额 */
  waterAmount?: number;

  /** 电费上期读数 */
  powerPreviousReading?: number;

  /** 电费本期读数 */
  powerCurrentReading?: number;

  /** 电费单价 */
  powerUnitPrice?: number;

  /** 电费金额 */
  powerAmount?: number;

  /** 其他费用 */
  otherFees: Array<{ name?: string; amount?: number }>;

  /** 实收金额 */
  paidAmount?: number;

  /** 收款日期（YYYY-MM-DD） */
  paidAt?: string;

  /** 收款方式 */
  paymentMethod?: string;

  /** 备注 */
  note?: string;
}

/** 校验后的领域命令（由 mapper 输出） */
export interface HistoryImportCommand {
  rowNumber: number;
  apartmentName: string;
  roomNo: string;
  tenantName: string;
  tenantPhone: string;
  billingMonth: string;
  billingDate: Date;
  leaseStartDate: Date;
  leaseEndDate: Date;
  rentAmount: number;
  water: UtilityImportLine;
  power: UtilityImportLine;
  otherFees: Array<{ name: string; amount: number }>;
  paidAmount: number;
  paidAt: Date;
  paymentMethod?: string;
  note?: string;
}

/** 水电导入行 */
export interface UtilityImportLine {
  previousReading?: number;
  currentReading?: number;
  unitPrice?: number;
  amount?: number;
}
