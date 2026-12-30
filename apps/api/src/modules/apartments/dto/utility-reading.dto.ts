import { Type } from 'class-transformer';
import {
  IsDateString,
  IsDefined,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MeterTransitionDto } from './meter-transition.dto';
export class DialDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9999999999) value: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(99999)
  price?: number;
  @IsOptional()
  @ValidateNested()
  @Type(() => MeterTransitionDto)
  transition?: MeterTransitionDto;
}
export class UtilityReadingDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) day: string;
  @IsDefined() @ValidateNested() @Type(() => DialDto) water: DialDto;
  @IsDefined() @ValidateNested() @Type(() => DialDto) power: DialDto;
  @IsOptional() @IsUUID() previousId?: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
export class DialSnapshot extends DialDto {
  start: number;
  usage: number;
  cost: number;
  readingId: string;
}
export class UtilitySnapshot {
  id: string;
  day: string;
  water: DialSnapshot;
  power: DialSnapshot;
  estimate: number;
  reason?: string;
  operatorId: string;
  replaced?: boolean;
}
export class UtilityBase {
  day: string;
  water: number;
  power: number;
}
