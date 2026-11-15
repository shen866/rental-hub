import { Type } from 'class-transformer';
import { IsArray, IsInt, ValidateNested } from 'class-validator';
import { CheckoutExtraFeeDto } from './checkout-extra-fee.dto';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

/**
 * 办理退租结算（POST /checkouts/:id/settle）：
 * 定损、终表读数、租金结算方式与押金退付方式在结算时提交，
 * 生成轧差结算账单与结算单快照，验收单推进为已结算。
 * 退租日期与发起方式以发起退租时落库的验收单为准。
 */
export class SettleCheckoutDto {
  /** 卫生费等临时结算费用，与押金合并轧差。 */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CheckoutExtraFeeDto)
  extraFees?: CheckoutExtraFeeDto[];

  /** 本次实际退还钥匙数量。 */
  @IsOptional()
  @IsInt()
  @Min(0)
  returnedKeyCount?: number;

  /** 本次实际退还的钥匙押金总额，未退填 0。 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  keyRefundAmount?: number;

  /** 租金结算模式，缺省 MONTHLY：完整月租不退；DAILY：转换区间按独立日价多退少补 */
  @IsOptional()
  @IsEnum(RentSettlementMode)
  rentSettlementMode?: RentSettlementMode;

  /** 独立日租金（元/天），DAILY 必填，不由月租推算 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  dailyRent?: number;

  /** 转日租起始日（须为起租日或后续租赁月边界；退租当天计费），缺省时按租约自动推导为最后一个完整租赁月起始日 */
  @IsOptional()
  @IsDateString({ strict: true })
  dailyRentStartDate?: string;

  /** 验收说明 */
  @IsOptional()
  @IsString()
  inspectionNote?: string;

  /** 验收确认的损坏扣款（结算账单正项，在轧差中从应退押金扣减） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  damageDeduction?: number;

  /** 终表水表读数（尾期水电实算依据） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  finalWaterReading?: number;

  /** 终表电表读数 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  finalPowerReading?: number;

  /** 本次结算补收金额；净额为正时必须全额现场收讫 */
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  paymentAmount?: number;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  /** 押金及净退付方式（有退付时缺省为 BANK_TRANSFER） */
  @IsOptional()
  @IsEnum(PaymentMethod)
  refundMethod?: PaymentMethod;
}
