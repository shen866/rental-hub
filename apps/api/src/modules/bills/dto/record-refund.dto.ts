import { IsEnum, IsNumber, Min, IsOptional, IsUUID } from 'class-validator';
import { PaymentMethod } from '../entities/payment-method.enum';

/** 登记已经实际退付的结算款项；不发起银行转账。 */
export class RecordRefundDto {
  /** 一次退款操作的稳定请求 ID，重试时原样使用。 */
  @IsOptional() @IsUUID() requestId?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;
}
