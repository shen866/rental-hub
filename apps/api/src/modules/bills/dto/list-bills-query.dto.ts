import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { PaginationQuery } from '../../../common/dto/pagination-query.dto';
import { BillStatus } from '../entities/bill.entity';

/** 账单列表查询参数 */
export class ListBillsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsEnum(BillStatus)
  status?: BillStatus;

  /** 仅看逾期（派生：dueDate < 今天且未结清，不落库） */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  overdue?: boolean;
}
