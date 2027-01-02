import {
  IsNumber,
  Min,
  Max,
  IsString,
  MaxLength,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { UtilityBase, UtilitySnapshot } from '../../apartments';
import { Expense } from '../entities/expense.entity';
export class UtilityBillDto {
  @IsUUID() readingId: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999999999) amount: number;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
export class UtilityMeterDto {
  base?: UtilityBase;
  records: UtilitySnapshot[];
  expenses: Expense[];
  contractExpenses: Expense[];
  operating: boolean;
}
