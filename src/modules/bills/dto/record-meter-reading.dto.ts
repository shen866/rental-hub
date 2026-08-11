import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

/** 录入抄表读数请求（同房间同日期水电各一条） */
export class RecordMeterReadingDto {
  @IsUUID()
  roomId: string;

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
