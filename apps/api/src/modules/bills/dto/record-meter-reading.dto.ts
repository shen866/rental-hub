import { Type } from 'class-transformer';
import { Matches, ValidateNested } from 'class-validator';
import { MeterTransitionDto } from './meter-transition.dto';
import { IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';

/** 录入抄表读数请求（每表计每租约每月一条；month 为 YYYY-MM，可提前录入下月） */
export class RecordMeterReadingDto {
  @IsUUID()
  roomId: string;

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
