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
import { TerminationReason } from '../termination-reason.enum';

/**
 * 退租请求（lease.terminate，两阶段流程）：
 * - 缺省（initiateOnly 不传或 false）：一步完成验收与结算（兼容一次性退租编排）；
 * - initiateOnly=true：只发起退租——租约进入退租中并生成「待结算」验收单，
 *   定损 / 终表读数 / 租金结算方式 / 押金退付等结算信息在退房结算页「办理结算」时提交。
 * 结算阶段生成一张轧差结算账单（租金调整/尾期水电/定损/违约金/赔偿/应退押金），
 * 所有周期账单与本次净结算均须现场结清后才能终止租约并释放房间。
 */
export class TerminateLeaseDto {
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

  /**
   * 只发起退租（不办理结算）：结算字段无需填写，
   * 后续经 POST /checkouts/:id/settle 提交结算信息完成收退结算
   */
  @IsOptional()
  initiateOnly?: boolean;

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

  /** 退租发起方式（提前退租必填）：TENANT 租客单方、LANDLORD 房东单方、MUTUAL 双方协商 */
  @IsOptional()
  @IsEnum(TerminationReason)
  terminationReason?: TerminationReason;

  /** 验收说明 */
  @IsOptional()
  @IsString()
  inspectionNote?: string;

  /** 验收确认的损坏扣款（结算账单正项，在轧差中从应退押金扣减） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  damageDeduction?: number;

  /** 退租日（缺省今天，YYYY-MM-DD） */
  @IsOptional()
  @IsDateString()
  terminateDate?: string;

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
