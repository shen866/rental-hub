import { ExpenseItem } from '../entities/expense-item.entity';
import { ExpenseStatus } from '../entities/expense.entity';

/** 作废应付响应（含清零后的应付条目） */
export class VoidExpenseResponseDto {
  id: string;

  organizationId: string;

  masterLeaseId: string;

  /** 出账日期（预付账期开始日） */
  billingDate: Date;

  /** 应付截止日期 */
  dueDate: Date;

  /** 应付状态：待付 / 待总表读数 / 已结清 / 已作废 */
  status: ExpenseStatus;

  totalAmount: number;

  paidAmount: number;

  note?: string | null;

  items: ExpenseItem[];

  createdAt: Date;

  updatedAt: Date;

  deletedAt?: Date | null;
}
