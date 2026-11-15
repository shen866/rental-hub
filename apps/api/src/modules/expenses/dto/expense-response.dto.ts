import { ExpenseItem } from '../entities/expense-item.entity';
import { ExpenseStatus } from '../entities/expense.entity';

/** 作废应付响应（含清零后的应付条目） */
export class VoidExpenseResponseDto {
  id: string;

  masterLeaseId: string;

  /** 实际出账日期 */
  billingDate: Date;

  /** 费用所属账期开始日 */
  periodStart: Date;

  /** 应付截止日期 */
  dueDate: Date;

  /** 应付状态：待付 / 待补录外部账单 / 已结清 / 已作废 */
  status: ExpenseStatus;

  totalAmount: number;

  paidAmount: number;

  note?: string | null;

  items: ExpenseItem[];

  createdAt: Date;

  updatedAt: Date;

  deletedAt?: Date | null;
}
