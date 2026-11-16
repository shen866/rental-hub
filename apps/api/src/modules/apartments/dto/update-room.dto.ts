import { ApiHideProperty } from '@nestjs/swagger';
import {
  Equals,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { RoomStatus } from '../entities/room.entity';
import { RoomCountsDto } from './room-counts.dto';

/** 更新房间请求 */
export class UpdateRoomDto extends RoomCountsDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  roomNo?: string;

  @IsOptional()
  @IsNumber()
  area?: number;

  @ApiHideProperty()
  @Equals(undefined, { message: '房间楼层只能在创建时设置' })
  floor?: never;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  furnishings?: string[];

  /** 挂牌目标价 */
  @IsOptional()
  @IsNumber()
  targetRent?: number;

  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;
}
