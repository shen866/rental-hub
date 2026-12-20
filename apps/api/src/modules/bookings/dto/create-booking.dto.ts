import { Transform } from 'class-transformer';
import {
  Matches,
  IsEnum,
  IsNumber,
  Min,
  Max,
  IsISO8601,
  IsUUID,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { PaymentMethod } from '../../../shared/payment-method.enum';

export class CreateBookingDto {
  /** 来源带看，与预订或签约一起结束。 */
  @IsOptional() @IsUUID() visitId?: string;

  /** 同一次定金登记重试时复用，兼作预订编号。 */
  @IsUUID()
  requestId: string;

  /** 已实际收取的预订定金（元）。 */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999.99)
  depositAmount: number;

  @IsEnum(PaymentMethod)
  depositMethod: PaymentMethod;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  contactName: string;

  @Matches(/^1\d{10}$/, { message: '请填写有效的手机号' })
  phone: string;

  @IsUUID()
  roomId: string;

  /** 计划入住日期（YYYY-MM-DD），入住日结束后自动取消。 */
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  checkInDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
