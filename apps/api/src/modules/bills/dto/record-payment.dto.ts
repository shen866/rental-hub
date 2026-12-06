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
} from 'class-validator';
import { ApiHideProperty } from '@nestjs/swagger';
import { PaymentMethod } from '../../../shared/payment-method.enum';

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

/** 租约收款可按列表顺序优先核销指定账单。 */
export class RecordLeasePaymentDto extends CashReceiptDto {
  /** 按选择顺序优先核销整单，省略时按账期分摊。 */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  statementIds?: string[];

  // 拒绝已停用的定向字段，防止旧请求落入租约自动分摊。
  @ApiHideProperty()
  @IsEmpty({ message: '请先调整费用，再登记整张账单收款' })
  discountAmount?: never;

  @ApiHideProperty()
  @IsEmpty({ message: '请先调整费用，再登记整张账单收款' })
  reductionBillId?: never;

  @ApiHideProperty()
  @IsEmpty({ message: '请用 statementIds 指定整张账单' })
  billIds?: never;

  @ApiHideProperty()
  @IsEmpty({ message: '请用 statementIds 指定整张账单' })
  statementId?: never;
}
