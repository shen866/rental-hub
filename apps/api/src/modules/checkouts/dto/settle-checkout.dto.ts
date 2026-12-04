import { ApiPropertyOptional } from '@nestjs/swagger';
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

/** 现场验收与收退信息。 */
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
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '退租结算时，省略沿用验收草稿，null 清除该项。',
  })
  inspectionNote?: string | null;

  /** 验收确认的损坏扣款（结算账单正项，在轧差中从应退押金扣减） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: '退租结算时，省略沿用验收草稿，null 清除该项。',
  })
  damageDeduction?: number | null;

  /** 终表水表读数（尾期水电实算依据） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: '退租结算时，省略沿用验收草稿，null 清除该项。',
  })
  finalWaterReading?: number | null;

  /** 终表电表读数 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: '退租结算时，省略沿用验收草稿，null 清除该项。',
  })
  finalPowerReading?: number | null;

  /** 登记收付时确认的结算净额，填报后按实际净额再次核对。 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  expectedNetAmount?: number;

  /** 本次结算补收金额；净额为正时必须全额现场收讫 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  paymentAmount?: number;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  /** 记录到现场补收流水的备注。 */
  @IsOptional()
  @IsString()
  paymentNote?: string;

  /** 实际退付方式，结算净额为负时必填。 */
  @IsOptional()
  @IsEnum(PaymentMethod)
  refundMethod?: PaymentMethod;
}
