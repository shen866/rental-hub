import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

/** 房东押金清算请求：被扣（DEDUCT）+ 回收（RECOVER），写流水 */
export class SettleLandlordDepositDto {
  /** 被房东扣减金额（欠费/损坏） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  deductAmount?: number;

  /** 从房东处回收金额 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  recoverAmount?: number;

  /** 回收方式（recoveredAmount > 0 时缺省为 BANK_TRANSFER） */
  @IsOptional()
  @IsEnum(PaymentMethod)
  recoverMethod?: PaymentMethod;

  @IsOptional()
  @IsString()
  note?: string;
}
