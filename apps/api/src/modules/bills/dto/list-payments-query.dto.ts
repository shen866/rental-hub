import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQuery } from '../../../common/dto/pagination-query.dto';
import { PaymentMethod } from '../entities/payment-method.enum';

/** 收款记录列表查询参数 */
export class ListPaymentsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;
}
