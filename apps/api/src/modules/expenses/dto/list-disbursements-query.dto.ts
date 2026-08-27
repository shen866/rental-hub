import { IsEnum, IsOptional } from 'class-validator';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

/** 付款记录列表查询参数 */
export class ListDisbursementsQueryDto {
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;
}
