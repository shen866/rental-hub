import { MeterTransitionDto } from '../../apartments';
import { TerminationReason } from '../../../shared/termination-reason.enum';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Matches,
  MaxLength,
  IsDateString,
  IsArray,
  IsInt,
  ValidateNested,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { CheckoutExtraFeeDto } from '../../inspections';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { PaymentMethod } from '../../../shared/payment-method.enum';

/** 现场验收与收退信息。 */
export class SettleCheckoutDto {
  /** 无预约直接交接，必须与服务器当天一致。 */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  handoverToday?: string;
  /** 当天提前退房的责任归属。 */
  @IsOptional() @IsEnum(TerminationReason) handoverReason?: TerminationReason;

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

  /** 租金结算模式，缺省 MONTHLY：完整月租不退；DAILY：本付款周期按实际入住天数与独立日价结算 */
  @IsOptional()
  @IsEnum(RentSettlementMode)
  rentSettlementMode?: RentSettlementMode;

  /** 独立日租金（元/天），DAILY 必填，不由月租推算 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  dailyRent?: number;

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

  /** 水表换表或回零的原始衔接依据。 */
  @IsOptional()
  @ValidateNested()
  @Type(() => MeterTransitionDto)
  waterTransition?: MeterTransitionDto;
  /** 电表换表或回零的原始衔接依据。 */
  @IsOptional()
  @ValidateNested()
  @Type(() => MeterTransitionDto)
  powerTransition?: MeterTransitionDto;
  /** 尾期抄表备注，同时保留在交接单。 */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  meterNote?: string;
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
