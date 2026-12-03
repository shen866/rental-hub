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
export class CashReceiptDto {
  /** 一次收款意图的稳定请求 ID，重试时原样使用。 */
  @IsUUID()
  requestId: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string;
}

export class RecordPaymentDto extends CashReceiptDto {
  /** 同时对指定费用开具减免差额单，须有账单调整权限。 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number;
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
