import {
  IsNumber,
  Min,
  IsOptional,
  IsString,
  MaxLength,
  IsDateString,
  Matches,
  IsUUID,
} from 'class-validator';
export class LeaseTransferPlanDto {
  /** 约定换房日，实际交接时确认新房起租日。 */
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  handoverDate: string;

  /** 约定换入的房间。 */
  @IsUUID()
  targetRoomId: string;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  initialWaterReading?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  initialPowerReading?: number;
  @IsOptional() @IsString() @MaxLength(500) planNote?: string;
  @IsOptional() @IsUUID() previousRoomId?: string;
  @IsOptional() @IsDateString({ strict: true }) previousDate?: string;
}
