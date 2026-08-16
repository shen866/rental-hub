import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ExpenseStatus } from '../entities/expense.entity';

/** 应付列表查询参数 */
export class ListExpensesQueryDto {
  @IsOptional()
  @IsEnum(ExpenseStatus)
  status?: ExpenseStatus;

  @IsOptional()
  @IsUUID()
  masterLeaseId?: string;
}
