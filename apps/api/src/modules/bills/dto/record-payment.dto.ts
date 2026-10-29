import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_DISCOUNT_AMOUNT } from '../../../common/utils/settlement.util';
import { PaymentMethod } from '../entities/payment-method.enum';

/** 收款请求（账单级与租约级共用） */
export class RecordPaymentDto {
  /** 一次收款意图的稳定请求 ID，重试时原样使用。 */
  @IsUUID()
  requestId: string;

  /** 第三方交易号；支付回调重试时必须原样携带。 */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  transactionId?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_DISCOUNT_AMOUNT)
  discountAmount?: number;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string;
}
