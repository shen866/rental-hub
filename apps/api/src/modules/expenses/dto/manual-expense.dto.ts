import {
  IsBoolean,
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

export enum ManualExpenseType {
  RENOVATION = '装修改造',
  CLEANING = '卫生清洁',
  BUSINESS = '商务活动',
  OTHER = '其他',
  UTILITY = '水电费用',
  MAINTENANCE = '维修维护',
  HOUSEKEEPING = '清洁保洁',
  BROKERAGE = '中介服务',
  COMPENSATION = '赔偿与损失',
  OTHER_EXPENSE = '其他支出',
}

export class ManualExpenseDto {
  @IsUUID() apartmentId: string;
  @IsOptional() @IsString() @MaxLength(200) payee?: string;
  @IsString() @MinLength(1) @MaxLength(100) expenseCategory: string;
  @IsOptional() @IsEnum(ManualExpenseType) expenseType?: ManualExpenseType;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  /** 是否登记时同步付款；缺省为已付款 */
  @IsOptional() @IsBoolean() paid?: boolean;
  /** 登记时付款的支付方式 */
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
