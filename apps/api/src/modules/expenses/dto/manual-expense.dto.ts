import { Transform, Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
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
  Matches,
} from 'class-validator';
import { PaymentMethod } from '../../../shared/payment-method.enum';

import { ManualExpenseType } from '../../../shared/opening-bill-categories';
export { ManualExpenseType } from '../../../shared/opening-bill-categories';

class ManualExpenseFields {
  @IsUUID() apartmentId: string;
  @IsOptional() @IsString() @MaxLength(200) payee?: string;
  @IsString() @Matches(/\S/) @MaxLength(100) expenseCategory: string;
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
export class ManualExpenseDto extends ManualExpenseFields {
  /** 同一笔登记重试时保持不变，旧客户端可省略。 */
  @IsOptional() @IsUUID() requestId?: string;
}
export class VoucherExpenseDto extends ManualExpenseDto {
  @Type(() => Number) declare amount: number;
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  declare paid?: boolean;
  @ApiProperty({ type: 'string', format: 'binary' }) file: string;
}
export class AdjustManualExpenseDto extends ManualExpenseFields {
  @IsInt() @Min(0) revision: number;
  @IsString() @Matches(/\S/) @MaxLength(1000) reason: string;
}

export class ShareCopyDto {
  @ApiProperty({ type: 'string', format: 'binary' }) file: string;
}
export class CopyResultDto {
  image?: string;
  shared: boolean;
}
