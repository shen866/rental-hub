import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { MeterScope, MeterType } from '../entities/meter.entity';

/** 创建表计请求（scope=ROOM 时必填 roomId） */
export class CreateMeterDto {
  @IsEnum(MeterScope)
  scope: MeterScope;

  @IsEnum(MeterType)
  type: MeterType;

  /** scope=ROOM 时所属房间 */
  @IsOptional()
  @IsUUID()
  roomId?: string;

  /** 表号（缺省自动生成） */
  @IsOptional()
  @IsString()
  code?: string;

  /** 倍率，缺省 1 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  multiplier?: number;

  /** 初始读数，缺省 0 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  initialValue?: number;
}
