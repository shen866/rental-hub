import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

/** 录入总表抄表读数请求（同日期水电各一条） */
export class RecordMasterMeterReadingDto {
  @IsDateString()
  readingDate: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  waterValue: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  powerValue: number;

  @IsOptional()
  @IsString()
  note?: string;
}
