import { ManualExpenseType } from './manual-expense.dto';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ExpenseSource, ExpenseStatus } from '../entities/expense.entity';

/** 应付列表视图：全部 / 待付/ 已付 / 已作废 */
export enum ExpenseListView {
  ALL = 'ALL',
  TODO = 'TODO',
  PAID = 'PAID',
  VOID = 'VOID',
}

/** 应付列表查询参数 */
export class ListExpensesQueryDto extends PaginationQueryDto {
  @IsOptional() @IsEnum(ManualExpenseType) expenseType?: ManualExpenseType;
  @IsOptional() @IsEnum(ExpenseSource) source?: ExpenseSource;
  @IsOptional() @IsEnum(ExpenseStatus) status?: ExpenseStatus;
  @IsOptional() @IsEnum(ExpenseListView) view?: ExpenseListView;
  @IsOptional() @IsUUID() apartmentId?: string;
  @IsOptional() @IsUUID() masterLeaseId?: string;
}
