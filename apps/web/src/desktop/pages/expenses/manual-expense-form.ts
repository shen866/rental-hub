import type { Dayjs } from 'dayjs';
import type { ManualExpenseDto } from '@rental-hub/api-client';

/** 手工支出表单值（日期字段为表单载体，提交时转 YYYY-MM-DD） */
export interface ManualExpenseFormValues {
  apartmentId: string;
  masterLeaseId?: string;
  payee: string;
  expenseCategory: string;
  amount: number;
  method: string;
  paid?: boolean;
  occurredDate: Dayjs;
  voucher?: string;
  note?: string;
}

/** 预填已知信息（如清退损失入口预填公寓、合同与分类） */
export interface ManualExpenseInitial {
  apartmentId?: string;
  masterLeaseId?: string;
  payee?: string;
  expenseCategory?: string;
  amount?: number;
}

/** 常见经营支出分类建议，支持自由输入 */
export const EXPENSE_CATEGORY_SUGGESTIONS = [
  '房东水电',
  '清退损失',
  '维修',
  '赔偿',
  '中介费',
  '其他',
].map((value) => ({ value }));

export function toDto(values: ManualExpenseFormValues): ManualExpenseDto {
  return {
    apartmentId: values.apartmentId,
    ...(values.masterLeaseId ? { masterLeaseId: values.masterLeaseId } : {}),
    payee: values.payee,
    expenseCategory: values.expenseCategory,
    amount: values.amount,
    ...(values.paid === undefined ? {} : { paid: values.paid }),
    method: values.method as NonNullable<ManualExpenseDto['method']>,
    occurredDate: values.occurredDate.format('YYYY-MM-DD'),
    ...(values.voucher ? { voucher: values.voucher } : {}),
    ...(values.note ? { note: values.note } : {}),
  };
}
