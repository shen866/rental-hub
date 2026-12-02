import { PickType } from '@nestjs/swagger';
import { KeyRecordViewDto } from '../../leases';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { LeaseCharge } from '../entities/lease-charge.entity';
import { PaymentMethod } from '../entities/payment-method.enum';

export class CreateLeaseChargeDto {
  @IsString() @MinLength(1) @MaxLength(50) name: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) monthlyAmount: number;
  @IsDateString({ strict: true }) startDate: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
export class ChangeLeaseChargePriceDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) monthlyAmount: number;
}
export class StopLeaseChargeDto {
  @IsDateString({ strict: true }) stopDate: string;
}
export class CreateIncidentalFeeDto {
  @IsUUID() requestId: string;
  @IsString() @MinLength(1) @MaxLength(50) name: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsDateString({ strict: true }) date: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
export class IssueKeysDto {
  @IsUUID() requestId: string;
  @IsInt() @Min(1) quantity: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amount: number;
  @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
export class ReturnKeysDto {
  @IsUUID() requestId: string;
  @IsInt() @Min(0) quantity: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amount: number;
  @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
export class LeaseChargesSummaryDto {
  charges: LeaseCharge[];
  keyRecords: KeyRecordViewDto[];
  keyHolding: number | null;
  keyDepositBalance: number;
}

export class RecurringLeaseChargeDto extends PickType(LeaseCharge, [
  'id',
  'leaseId',
  'name',
  'monthlyAmount',
] as const) {}
