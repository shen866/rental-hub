import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RentCycle } from '../../leases/entities/lease.entity';
import { UtilityBillingMode } from '../entities/master-lease.entity';
import { EscalationStepDto } from './escalation-step.dto';

/** 抄表结算（缺省）时水电单价必填 */
const isMeteredBilling = (dto: RenewMasterLeaseDto) =>
  (dto.utilityBillingMode ?? UtilityBillingMode.METERED) ===
  UtilityBillingMode.METERED;

/**
 * 续租请求：新合同参数独立录入（递增/免租不自动续接，缺省重置为空）；
 * startDate 固定为旧合同 endDate + 1 天，无空窗。
 */
export class RenewMasterLeaseDto {
  @IsDateString()
  endDate: string;

  /** 新合同整租租金（建议预填旧合同末期名义租金，由经办人定价） */
  @IsNumber()
  @IsPositive()
  rentAmount: number;

  @IsOptional()
  @IsEnum(RentCycle)
  rentCycle?: RentCycle;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number;

  /** 新合同付房东押金（缺省沿用旧合同押金金额） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  depositAmount?: number;

  /** 新合同水电结算方式：METERED=抄表结算（缺省），LANDLORD_BILL=房东直缴 */
  @IsOptional()
  @IsEnum(UtilityBillingMode)
  utilityBillingMode?: UtilityBillingMode;

  /** METERED 必填，LANDLORD_BILL 选填但须为正数 */
  @ValidateIf(
    (o: RenewMasterLeaseDto) =>
      isMeteredBilling(o) || o.waterUnitPrice !== undefined,
  )
  @IsNumber()
  @IsPositive()
  waterUnitPrice?: number;

  /** METERED 必填，LANDLORD_BILL 选填但须为正数 */
  @ValidateIf(
    (o: RenewMasterLeaseDto) =>
      isMeteredBilling(o) || o.powerUnitPrice !== undefined,
  )
  @IsNumber()
  @IsPositive()
  powerUnitPrice?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  freeRentDays?: number;

  /** 递增档位（可多次递增；到达起始周期当期生效，按 startCycle 升序依次应用） */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EscalationStepDto)
  escalations?: EscalationStepDto[];
}
