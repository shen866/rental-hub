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
  /** 安装范围；缺省按是否指定房间自动判定（房间=分表，否则=总表） */
  @IsOptional()
  @IsEnum(MeterScope)
  scope?: MeterScope;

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

  /** 初始读数，缺省 0 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  initialValue?: number;
}
