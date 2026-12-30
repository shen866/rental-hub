import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { DepositTransactionType } from '../../deposit-accounts/entities/deposit-transaction.entity';

export class RoomDepositInputDto {
  @IsUUID() requestId: string;
  @IsEnum(DepositTransactionType) type: DepositTransactionType;
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99999999.99)
  amount: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) expectedBalance: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) expectedDueAmount: number;
  @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}
export class RoomDepositSummaryDto {
  balance?: number;
  depositDueAmount?: number;
  unpaidAmount?: number;
  totalDueAmount: number;
  monthlyRent: number;
}
