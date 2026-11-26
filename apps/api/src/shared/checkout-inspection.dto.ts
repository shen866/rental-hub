import {
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CheckoutInspectionDto {
  @IsOptional() @IsNumber() @Min(0) finalWaterReading?: number;
  @IsOptional() @IsNumber() @Min(0) finalPowerReading?: number;
  @IsOptional() @IsNumber() @Min(0) damageDeduction?: number;
  @IsOptional() @IsString() @MaxLength(2000) inspectionNote?: string;
}
