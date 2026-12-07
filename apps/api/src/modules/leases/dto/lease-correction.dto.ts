import { ApiPropertyOptional } from '@nestjs/swagger';
import { RentCycle } from '../../../shared/rent-cycle';
import { ContractScheduleFieldsDto } from '../../../shared/rent-change.dto';
import { Type } from 'class-transformer';
import {
  IsDateString,
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsInt,
  Min,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { LeaseFeeInputDto } from './create-lease.dto';

export class CorrectableTermsDto extends ContractScheduleFieldsDto {
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  rentAmount: number;
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  waterUnitPrice: number;
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  powerUnitPrice: number;
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LeaseFeeInputDto)
  fees: LeaseFeeInputDto[];
  @IsString()
  note: string;
}

export class LeaseCorrectionVersionDto extends CorrectableTermsDto {
  @ApiPropertyOptional({ enum: RentCycle })
  declare rentCycle?: RentCycle;

  versionId: string;
  title: string;
  revision: string;
}
export class PreviewLeaseCorrectionDto extends CorrectableTermsDto {
  @IsUUID() versionId: string;
  @Matches(/^[a-f0-9]{64}$/) revision: string;
  @IsString() @IsNotEmpty() @Matches(/\S/) @MaxLength(500) reason: string;
}
export class ConfirmLeaseCorrectionDto extends PreviewLeaseCorrectionDto {
  @IsUUID() requestId: string;
  @Matches(/^[a-f0-9]{64}$/) previewToken: string;
}
export class LeaseCorrectionLineDto {
  ref: string;
  name: string;
  periodStart: string;
  periodEnd: string;
  collected: number;
  refund: number;
  amount: number;
}
export class LeaseCorrectionPreviewDto {
  token: string;
  lines: LeaseCorrectionLineDto[];
  nextBillingDate?: string;
}
export class LeaseCorrectionResultDto {
  id: string;
}
