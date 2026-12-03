import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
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
  @ApiPropertyOptional({ type: Number, nullable: true })
  area?: number | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true })
  @IsOptional()
  @IsInt()
  floor?: number | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  furnishings?: string[];

  /** 挂牌目标价 */
  @IsOptional()
  @IsNumber()
  @ApiPropertyOptional({ type: Number, nullable: true })
  targetRent?: number | null;

  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;
}
