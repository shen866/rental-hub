import { IsEnum, IsOptional } from 'class-validator';
import { PaymentMethod } from '../entities/payment-method.enum';

/** 收款记录列表查询参数 */
export class ListPaymentsQueryDto {
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;
}
