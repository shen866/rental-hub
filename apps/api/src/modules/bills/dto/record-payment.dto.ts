import {
  IsArray,
  ArrayUnique,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { PaymentMethod } from '../entities/payment-method.enum';

/** 收款请求（账单级与租约级共用） */
export class RecordPaymentDto {
  /** 一次收款意图的稳定请求 ID，重试时原样使用。 */
  @IsUUID()
  requestId: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  /** 减免/抹零金额；上限由剩余应收决定，不再限制固定金额 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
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

/** 租约收款可按列表顺序优先核销指定账单。 */
export class RecordLeasePaymentDto extends RecordPaymentDto {
  /** 本次优先核销的整张账单。 */
  @IsOptional()
  @IsUUID()
  statementId?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  billIds?: string[];
}
