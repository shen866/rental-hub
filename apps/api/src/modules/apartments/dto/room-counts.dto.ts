import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_ROOM_COUNT } from '../../../shared/room-layout';

/** null 表示数量未知，省略字段时更新接口保留原值。 */
export class RoomCountsDto {
  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 0,
    maximum: MAX_ROOM_COUNT,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ROOM_COUNT)
  bedroomCount?: number | null;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 0,
    maximum: MAX_ROOM_COUNT,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ROOM_COUNT)
  bathroomCount?: number | null;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 0,
    maximum: MAX_ROOM_COUNT,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ROOM_COUNT)
  livingRoomCount?: number | null;
}
