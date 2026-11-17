import type { Dayjs } from 'dayjs';
import {
  manualExpenseName,
  manualExpenseNames,
  type ManualExpenseDto,
} from '@rental-hub/api-client';

/** 手工支出表单值（日期字段为表单载体，提交时转 YYYY-MM-DD） */
export interface ManualExpenseFormValues {
  apartmentId: string;
  payee: string;
  expenseCategory: string;
  expenseType: NonNullable<ManualExpenseDto['expenseType']>;
  amount: number;
  method: string;
  paid?: boolean;
  occurredDate: Dayjs;
  voucher?: string;
  note?: string;
}

/** 预填已知信息（如清退损失入口预填公寓与分类） */
export interface ManualExpenseInitial {
  apartmentId?: string;
  payee?: string;
  expenseCategory?: string;
  amount?: number;
}

/** 常见经营支出名称建议，支持自由输入 */
export const expenseNameOptions = manualExpenseNames.map((value) => ({
  value,
}));

export function toDto(values: ManualExpenseFormValues): ManualExpenseDto {
  return {
    apartmentId: values.apartmentId,
    payee: values.payee,
    expenseCategory: manualExpenseName(values.expenseCategory),
    expenseType: values.expenseType,
    amount: values.amount,
    ...(values.paid === undefined ? {} : { paid: values.paid }),
    method: values.method as NonNullable<ManualExpenseDto['method']>,
    occurredDate: values.occurredDate.format('YYYY-MM-DD'),
    ...(values.voucher ? { voucher: values.voucher } : {}),
    ...(values.note ? { note: values.note } : {}),
  };
}
