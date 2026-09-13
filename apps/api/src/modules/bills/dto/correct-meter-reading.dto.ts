import {
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/** 更正抄表读数请求：被动修改 value / readingDate，原因必填留痕 */
export class CorrectMeterReadingDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  value?: number;

  @IsOptional()
  @IsDateString()
  readingDate?: string;

  @IsString()
  @IsNotEmpty({ message: '请填写更正原因' })
  @MaxLength(200)
  reason: string;
}
