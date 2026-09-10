import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ExpenseStatus } from '../entities/expense.entity';

/** 应付列表查询参数 */
export class ListExpensesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(ExpenseStatus)
  status?: ExpenseStatus;

  @IsOptional()
  @IsUUID()
  masterLeaseId?: string;
}
