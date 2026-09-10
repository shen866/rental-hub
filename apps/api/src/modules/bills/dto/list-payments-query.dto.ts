import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { PaymentMethod } from '../entities/payment-method.enum';

/** 收款记录列表查询参数 */
export class ListPaymentsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;
}
