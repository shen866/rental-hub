import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  Min,
} from 'class-validator';
import { RentCycle } from '../../leases/entities/lease.entity';

/**
 * 续租请求：新合同参数独立录入（递增/免租不自动续接，缺省重置为 0/1）；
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

  /** 新合同付房东押金（缺省沿用旧合同押金金额） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  depositAmount?: number;

  @IsNumber()
  @IsPositive()
  waterUnitPrice: number;

  @IsNumber()
  @IsPositive()
  powerUnitPrice: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  freeRentDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  escalationRate?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  escalationStartCycle?: number;
}
