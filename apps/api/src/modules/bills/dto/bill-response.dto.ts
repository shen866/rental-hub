import { MeterType } from '../../apartments/entities/meter.entity';
import { ApiProperty, PickType } from '@nestjs/swagger';
import { AmountConfirmation, BillCategory } from '../entities/receivable.types';
import {
  BillAdjustmentType,
  BillSource,
  BillStatus,
} from '../entities/bill.entity';
import { Payment } from '../entities/payment.entity';

/** 账单详情中的收款视图，附带原收款剩余可退款额。 */
export class BillPaymentResponseDto extends Payment {
  refundableAmount: number;
}

/** 账单响应（标量字段，无关联对象） */
export class BillResponseDto {
  /** 费用详情及其原单按所属整单交租日派生的账期。 */
  billingMonth?: string;
  statementId?: string | null;
  issuedAmount?: number | null;
  openingPaidAmount: number;
  openingReductionAmount: number;
  importBatchId?: string | null;
  historicalRef?: string | null;

  id: string;

  leaseId: string;
  category: BillCategory;

  /** 参与抄表核算的表计类型。 */
  @ApiProperty({ enum: MeterType, nullable: true })
  meterType: MeterType | null;
  confirmation: AmountConfirmation;
  confirmationReason?: string | null;
  billingCycleStart: Date;
  periodEnd: Date;
  settlementOffsetAmount: number;

  /** 账单编号：ZD + 出账年月 + 4 位序号（如 ZD2026090001） */
  ref: string;

  /** 费用名称。 */
  name: string;

  /** 实际出账日期 */
  billingDate: Date;

  /** 费用实际覆盖区间的开始日 */
  periodStart: Date;

  /** 应收截止日期 */
  dueDate: Date | null;

  /** 账单状态：待收 / 待抄表 / 已结清 / 已作废 / 已核销 */
  status: BillStatus;

  /** 账单来源：外部导入 / 首期 / 周期 / 退租轧差结算 / 押金 / 工单 / 合同外费用 */
  source: BillSource;

  @ApiProperty({ type: Number, nullable: true })
  totalAmount: number | null;

  paidAmount: number;
  @ApiProperty({ type: Number, nullable: true })
  confirmedAmount: number | null;
  revision: number;
  adjustsBillId?: string | null;
  adjustmentType?: BillAdjustmentType | null;
  amountLockedAt?: Date | null;

  note?: string | null;

  createdAt: Date;

  updatedAt: Date;

  deletedAt?: Date | null;
}

/** 账单详情响应（含收退款流水与派生逾期标记） */
export class BillDetailResponseDto extends BillResponseDto {
  /** 核销尾款中仍可专门追缴的金额。 */
  recoverableAmount: number;
  collectibleAmount: number;
  refundAvailable: number;
  originalBill?: BillResponseDto | null;
  adjustmentBills: BillResponseDto[];

  payments: BillPaymentResponseDto[];

  /** 派生字段：未结清且已过应收截止日期 */
  isOverdue: boolean;
}

/** 作废账单响应（保留原费用金额） */
export class VoidBillResponseDto extends BillResponseDto {
  collectibleAmount: number;
  refundAvailable: number;
}

/** 交割前的原账快照，不附带收款人和租客信息。 */
export class HandoverBillDto extends PickType(BillResponseDto, [
  'id',
  'ref',
  'name',
  'billingDate',
  'totalAmount',
  'paidAmount',
  'status',
  'settlementOffsetAmount',
] as const) {}
