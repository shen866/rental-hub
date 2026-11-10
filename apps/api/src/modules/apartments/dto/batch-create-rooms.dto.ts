import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

/** 单个房间的批量创建项 */
export class BatchRoomItemDto {
  @IsString()
  @IsNotEmpty()
  roomNo: string;

  /** 户型；缺省按“单间”建档，后续可在房间编辑中补充 */
  @IsOptional()
  @IsString()
  layout?: string;

  @IsOptional()
  @IsNumber()
  area?: number;

  @IsOptional()
  @IsInt()
  floor?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  furnishings?: string[];

  /** 挂牌目标价 */
  @IsOptional()
  @IsNumber()
  targetRent?: number;
}

/** 批量创建房间请求 */
export class BatchCreateRoomsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => BatchRoomItemDto)
  rooms: BatchRoomItemDto[];
}
