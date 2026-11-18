import { BillItem } from '../entities/bill-item.entity';
import { BillSource, BillStatus } from '../entities/bill.entity';
import { Payment } from '../entities/payment.entity';

/** 账单详情中的收款视图，附带原收款剩余可退款额。 */
export class BillPaymentResponseDto extends Payment {
  refundableAmount: number;
}

/** 账单响应（标量字段，无关联对象） */
export class BillResponseDto {
  openingPaidAmount: number;
  openingReductionAmount: number;
  importBatchId?: string | null;
  historicalRef?: string | null;

  id: string;

  leaseId: string;

  /** 账单编号：ZD + 出账年月 + 4 位序号（如 ZD2026090001） */
  ref: string;

  /**
   * 账单名称：归属场所 + 核心名——首期账单「首期账单」、周期账单「公寓名 房号 · YYYY-MM 账期」、
   * 退租结算「公寓名 房号 · 退租结算」、押金账单取押金条目名、外部导入「外部导入账单」；
   * 存量数据可能为空
   */
  name?: string | null;

  /** 实际出账日期 */
  billingDate: Date;

  /** 费用所属账期开始日 */
  periodStart: Date;

  /** 应收截止日期 */
  dueDate: Date | null;

  /** 账单状态：待收 / 待抄表 / 已结清 / 已作废 / 已核销 */
  status: BillStatus;

  /** 账单来源：外部导入 / 首期 / 周期 / 退租轧差结算 / 押金 / 工单 / 合同外费用 */
  source: BillSource;

  totalAmount: number;

  paidAmount: number;
  confirmedAmount: number;
  revision: number;

  note?: string | null;

  createdAt: Date;

  updatedAt: Date;

  deletedAt?: Date | null;
}

/** 账单详情响应（含账单条目、收退款流水与派生逾期标记） */
export class BillDetailResponseDto extends BillResponseDto {
  collectibleAmount: number;
  refundAvailable: number;
  unconfirmedItems: BillItem[];
  items: BillItem[];

  payments: BillPaymentResponseDto[];

  /** 派生字段：未结清且已过应收截止日期 */
  isOverdue: boolean;
}

/** 作废账单响应（含清零后的账单条目） */
export class VoidBillResponseDto extends BillResponseDto {
  collectibleAmount: number;
  refundAvailable: number;
  unconfirmedItems: BillItem[];
  items: BillItem[];
}
