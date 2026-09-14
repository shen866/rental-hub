import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ManualExpenseDto {
  @IsUUID() apartmentId: string;
  @IsOptional() @IsUUID() masterLeaseId?: string;
  @IsString() @MinLength(1) @MaxLength(200) payee: string;
  @IsString() @MinLength(1) @MaxLength(100) expenseCategory: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsDateString() occurredDate: string;
  @IsDateString() dueDate: string;
  @IsOptional() @IsString() @MaxLength(2000) voucher?: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}
export class AdjustManualExpenseDto extends ManualExpenseDto {
  @IsInt() @Min(0) revision: number;
  @IsString() @MinLength(1) @MaxLength(1000) reason: string;
}
