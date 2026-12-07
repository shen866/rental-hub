import {
  ApiProperty,
  ApiHideProperty,
  IntersectionType,
  OmitType,
} from '@nestjs/swagger';
import { RentCycle } from './rent-cycle';
import {
  IsDateString,
  Equals,
  IsNotEmpty,
  IsInt,
  IsOptional,
  IsNumber,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ContractScheduleFieldsDto {
  @IsOptional()
  @ApiProperty({ enum: [RentCycle.MONTHLY] })
  @Equals(RentCycle.MONTHLY)
  rentCycle?: RentCycle;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  depositAmount?: number;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string | null;
}

export class RentChangeDto extends ContractScheduleFieldsDto {
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  effectiveDate: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999.99)
  rentAmount?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(500)
  reason: string;
}

export class RentChangeConfirmationDto extends RentChangeDto {
  @IsOptional()
  @IsDateString({ strict: true })
  expectedEffectiveDate?: string;
}

export class RentChangePreviewDto {
  effectiveDate: string;
}

export class RentChangeRevisionDto {
  @IsInt()
  @Min(0)
  revision: number;
}

export class UpdateRentChangeDto extends IntersectionType(
  OmitType(RentChangeDto, ['effectiveDate']),
  RentChangeRevisionDto,
) {}

class RentChangeSnapshot extends RentChangeDto {
  @ApiProperty({ enum: RentCycle, required: false })
  declare rentCycle?: RentCycle;

  id: string;
  operatorId: string;
  revision?: number;
  correctedAt?: string;
  correctedById?: string;

  cancelledAt?: string;
  cancelledById?: string;
  requestedDate?: string;
  previousEndDate?: string | null;
  termsVersionIds?: string[];
}

export class RentChangeRecord extends RentChangeSnapshot {
  @ApiHideProperty()
  previousRevisions?: RentChangeSnapshot[];
}
