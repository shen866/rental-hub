import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { RoomStatus } from '../entities/room.entity';

/** 更新房间请求 */
export class UpdateRoomDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  roomNo?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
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

  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;
}
