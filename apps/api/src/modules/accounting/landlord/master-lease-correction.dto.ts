import { ContractScheduleFieldsDto } from '../../../shared/rent-change.dto';
import { Type } from 'class-transformer';
import { EscalationStepDto } from '../../master-leases';
import {
  IsDateString,
  IsArray,
  IsOptional,
  ValidateNested,
  IsInt,
  IsNumber,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class MasterLeaseCorrectionDto extends ContractScheduleFieldsDto {
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  rentStartDate?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999.99)
  rentAmount: number;

  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay: number;

  @IsString()
  @Matches(/\S/)
  @MaxLength(500)
  reason: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EscalationStepDto)
  escalations?: EscalationStepDto[];

  @IsString()
  revision: string;

  @IsOptional()
  @Matches(/^[a-f0-9]{64}$/)
  previewToken?: string;
}

export class MasterLeaseCorrectionPeriodDto {
  expenseId?: string;
  previousStart?: string;
  previousEnd?: string;
  previousAmount: number;
  proposedStart?: string;
  proposedEnd?: string;
  proposedAmount: number;
  difference: number;
}

export class MasterLeaseCorrectionPreviewDto {
  token: string;
  periods: MasterLeaseCorrectionPeriodDto[];
  depositDifference: number;
  nextBillingDate?: string;
}
