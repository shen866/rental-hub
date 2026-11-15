import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RentCycle } from '../../leases/entities/lease.entity';
import { EscalationStepDto } from './escalation-step.dto';

/** 录入已签署的拿房合同 */
export class SignMasterLeaseDto {
  @IsUUID()
  apartmentId: string;

  @IsUUID()
  landlordId: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsEnum(RentCycle)
  rentCycle: RentCycle;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number;

  /** 整租租金（递增基数） */
  @IsNumber()
  @IsPositive()
  rentAmount: number;

  /** 付房东押金 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  depositAmount?: number;

  /** 水电按房东账单手工登记 */
  /** 记录用水价（不参与应付计算） */
  @IsOptional()
  @IsNumber()
  @IsPositive()
  waterUnitPrice?: number;

  /** 记录用电价（不参与应付计算） */
  @IsOptional()
  @IsNumber()
  @IsPositive()
  powerUnitPrice?: number;

  /** 起收租日期（首个应付账期判定依据，YYYY-MM-DD；其前不产生应付） */
  @IsOptional()
  @IsDateString()
  rentStartDate?: string;

  /** 递增档位（可多次递增；到达起始周期当期生效，按 startCycle 升序依次应用） */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EscalationStepDto)
  escalations?: EscalationStepDto[];
}
