import { IsEnum, IsNumber, Min } from 'class-validator';
import { PaymentMethod } from '../entities/payment-method.enum';

/** 登记已经实际退付的结算款项；不发起银行转账。 */
export class RecordRefundDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;
}
