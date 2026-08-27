import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

/**
 * 押金清算请求（deposit.settle）：
 * 抵扣未结账单（按账期从旧到新）→ 余款退还；押金不足部分改标尾账继续追缴。
 */
export class SettleDepositDto {
  /** 押金余款退回方式（缺省 BANK_TRANSFER） */
  @IsOptional()
  @IsEnum(PaymentMethod)
  refundMethod?: PaymentMethod;

  /** 清算备注 */
  @IsOptional()
  @IsString()
  note?: string;
}
