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
  Matches,
} from 'class-validator';
import { LeaseCharge } from '../entities/lease-charge.entity';
import { PaymentMethod } from '../entities/payment-method.enum';

export class CreateLeaseChargeDto {
  @IsString() @MinLength(1) @MaxLength(50) name: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) monthlyAmount: number;
  /** 租期内的开通日期，可预约未来月份。 */
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startDate: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
export class ChangeLeaseChargePriceDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) monthlyAmount: number;
}
export class StopLeaseChargeDto {
  /** 最后使用日。预约开通前传今天可取消预约。 */
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  stopDate: string;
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
