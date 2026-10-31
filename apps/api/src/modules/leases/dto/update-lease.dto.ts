import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  Max,
  Min,
} from 'class-validator';

export class UpdateLeaseDto {
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  rentAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  managementFee?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  waterUnitPrice?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  powerUnitPrice?: number;
}
