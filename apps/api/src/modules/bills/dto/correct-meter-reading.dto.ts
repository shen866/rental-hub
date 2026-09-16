import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

/** 更正抄表读数请求：被动修改 value / month（YYYY-MM），原因必填留痕 */
export class CorrectMeterReadingDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  value?: number;

  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: '月份格式应为 YYYY-MM' })
  month?: string;

  @IsString()
  @IsNotEmpty({ message: '请填写更正原因' })
  @MaxLength(200)
  reason: string;
}
