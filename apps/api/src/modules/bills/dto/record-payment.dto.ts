import {
  IsArray,
  ArrayUnique,
  IsEmpty,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { ApiHideProperty } from '@nestjs/swagger';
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
  /** 按选择顺序优先核销整单，省略时按账期分摊。 */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  statementIds?: string[];

  /** 减免并收款时对应的原费用。 */
  @IsOptional()
  @IsUUID()
  reductionBillId?: string;

  // 全局白名单默认忽略未知字段；旧客户端须明确失败，避免误走自动分摊。
  @ApiHideProperty()
  @IsEmpty({ message: '请用 statementIds 指定整张账单' })
  billIds?: never;

  @ApiHideProperty()
  @IsEmpty({ message: '请用 statementIds 指定整张账单' })
  statementId?: never;
}
