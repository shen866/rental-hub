import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { MeterTransitionDto } from '../../bills';
import { IsNumber, IsOptional, IsString, Matches, Min } from 'class-validator';

/** 录入总表抄表读数请求（每拿房合同每月一条；month 为 YYYY-MM） */
export class RecordMasterMeterReadingDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: '月份格式应为 YYYY-MM' })
  month: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  waterValue: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  powerValue: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => MeterTransitionDto)
  waterTransition?: MeterTransitionDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => MeterTransitionDto)
  powerTransition?: MeterTransitionDto;

  @IsOptional()
  @IsString()
  note?: string;
}
