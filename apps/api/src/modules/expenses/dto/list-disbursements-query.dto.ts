import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQuery } from '../../../common/dto/pagination-query.dto';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

/** 付款记录列表查询参数 */
export class ListDisbursementsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;
}
