import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { RentCycle } from '../entities/lease.entity';

export class CreateLeaseDto {
  @IsUUID()
  roomId: string;

  @IsUUID()
  tenantId: string;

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

  @IsNumber()
  @IsPositive()
  rentAmount: number;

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

  @IsOptional()
  @IsNumber()
  @Min(0)
  roomDepositAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  keyDepositAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  initialWaterReading?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  initialPowerReading?: number;

  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;

  @IsOptional()
  @IsString()
  note?: string;
}
