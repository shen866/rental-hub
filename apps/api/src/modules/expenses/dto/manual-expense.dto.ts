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
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

export class ManualExpenseDto {
  @IsUUID() apartmentId: string;
  @IsOptional() @IsUUID() masterLeaseId?: string;
  @IsString() @MinLength(1) @MaxLength(200) payee: string;
  @IsString() @MinLength(1) @MaxLength(100) expenseCategory: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  /** 支付方式：登记即完成支出，按发生日期登记一笔付款 */
  @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @IsDateString() occurredDate: string;
  /** 截止日期；缺省与发生日期一致（单人经营不需要单独维护应付账龄） */
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsString() @MaxLength(2000) voucher?: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}
export class AdjustManualExpenseDto extends ManualExpenseDto {
  @IsInt() @Min(0) revision: number;
  @IsString() @MinLength(1) @MaxLength(1000) reason: string;
}
