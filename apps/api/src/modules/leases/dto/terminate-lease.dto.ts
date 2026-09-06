import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { RentSettlementMode } from '../../bills/utils/rent-calculator';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { TerminationReason } from '../../checkouts/termination-reason.enum';

/**
 * 退租请求（lease.terminate，§5.3）：
 * 验收信息 + 终表读数；租金按完整月或独立日租价结算、尾期水电按读数实算。
 * 退租生成一张轧差结算账单（租金调整/尾期水电/定损/违约金/赔偿/应退押金），
 * 原周期账单保持不变，未付部分退租后走正常收款流程。
 */
export class TerminateLeaseDto {
  /** 租金结算模式，缺省 MONTHLY：完整月租不退；DAILY：转换区间按独立日价多退少补 */
  @IsOptional()
  @IsEnum(RentSettlementMode)
  rentSettlementMode?: RentSettlementMode;

  /** 独立日租金（元/天），DAILY 必填，不由月租推算 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  dailyRent?: number;

  /** 转日租起始日，DAILY 必填，须为起租日或后续租赁月边界；退租当天计费 */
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

  /** 押金退付方式（有已收押金时缺省为 BANK_TRANSFER） */
  @IsOptional()
  @IsEnum(PaymentMethod)
  refundMethod?: PaymentMethod;
}
