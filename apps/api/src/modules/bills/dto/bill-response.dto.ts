import { BillItem } from '../entities/bill-item.entity';
import { BillSource, BillStatus } from '../entities/bill.entity';

/** 账单响应（标量字段，无关联对象） */
export class BillResponseDto {
  id: string;

  organizationId: string;

  leaseId: string;

  /** 出账日期（预付账期开始日） */
  billingDate: Date;

  /** 应收截止日期 */
  dueDate: Date;

  /** 账单状态：待收 / 待抄表 / 已结清 / 已作废 / 已核销 */
  status: BillStatus;

  /** 账单来源（默认周期账单；尾账由原未结账单改标 SETTLEMENT，不新建重复账单） */
  source: BillSource;

  totalAmount: number;

  paidAmount: number;

  note?: string | null;

  createdAt: Date;

  updatedAt: Date;

  deletedAt?: Date | null;
}

/** 作废账单响应（含清零后的账单条目） */
export class VoidBillResponseDto extends BillResponseDto {
  items: BillItem[];
}
