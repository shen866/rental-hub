import {
  ValidateIf,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PickType } from '@nestjs/swagger';
import { CreateLeaseDto } from './create-lease.dto';

export class EditLeaseDto extends PickType(CreateLeaseDto, [
  'fees',
  'rentAmount',
  'waterUnitPrice',
  'powerUnitPrice',
  'startDate',
  'endDate',
] as const) {
  @IsDateString() revision: string;
  @IsInt() @Min(1) @Max(31) paymentDay: number;
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  depositAmount: number;
  @IsBoolean() autoRenew: boolean;
  @IsString() @MaxLength(500) note: string;
}
export class ChangeLeaseTermDto {
  @IsDateString() revision: string;
  @ValidateIf((_, value) => value !== null)
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate: string | null;
  @IsBoolean() autoRenew: boolean;
  @IsString() @Matches(/\S/) @MaxLength(500) reason: string;
}
export class ChangeLeaseDepositDto extends PickType(ChangeLeaseTermDto, [
  'revision',
  'reason',
] as const) {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  depositAmount: number;
}
