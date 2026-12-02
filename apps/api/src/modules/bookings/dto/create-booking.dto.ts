import { Transform } from 'class-transformer';
import {
  Matches,
  IsISO8601,
  IsUUID,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateBookingDto {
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
