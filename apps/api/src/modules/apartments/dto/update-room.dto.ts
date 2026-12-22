import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  MaxLength,
  Matches,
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
  @Matches(/\S/)
  @MaxLength(32)
  @ApiPropertyOptional({ type: String, nullable: true })
  layout?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/\S/)
  @MaxLength(16)
  @ApiPropertyOptional({ type: String, nullable: true })
  direction?: string | null;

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
