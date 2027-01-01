import { OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Matches,
  ValidateNested,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { MeterTransitionDto } from '../../apartments';

/** 录入抄表读数请求（每表计每租约每月一条；month 为 YYYY-MM，可提前录入下月） */
export class RecordMeterReadingDto {
  @IsUUID()
  roomId: string;

  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: '月份格式应为 YYYY-MM' })
  month: string;

  /** 目标租约；历史月份补抄必填，禁止隐式关联当前租约 */
  @IsOptional()
  @IsUUID()
  leaseId?: string;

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

/** 单间允许只填水表或电表，批量录入仍要求两项齐全。 */
export class RoomMeterReadingDto extends OmitType(RecordMeterReadingDto, [
  'waterValue',
  'powerValue',
] as const) {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  waterValue?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  powerValue?: number;
}
