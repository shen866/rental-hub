import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { RoomStatus } from '../entities/room.entity';

/** 房间列表查询参数 */
export class ListRoomsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;

  @IsOptional()
  @IsDateString()
  availableFrom?: string;

  @IsOptional()
  @IsDateString()
  availableTo?: string;

  /** 关键词：模糊匹配房间号 */
  @IsOptional()
  keyword?: string;
}
