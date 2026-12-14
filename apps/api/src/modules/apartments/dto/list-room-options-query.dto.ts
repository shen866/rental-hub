import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { RoomStatus } from '../entities/room.entity';

/**
 * 房间选项（下拉框/筛选器/签约选房用）。
 * 除标识与归属外带上户型展示所需的最小字段，避免选择器再逐房间拉详情。
 */
export class RoomOptionDto {
  @ApiProperty({
    description: '当前是否存在影响出租的未完成工单；字段名保留兼容',
  })
  isRenovating: boolean;

  @ApiProperty({ description: '房间是否已被定金预订锁定' })
  hasOpenBooking: boolean;

  @ApiProperty({ description: '房间 id' })
  id: string;

  @ApiProperty({ description: '房间号' })
  roomNo: string;

  @ApiProperty({ enum: RoomStatus, description: '房间状态' })
  status: RoomStatus;

  @ApiProperty({ description: '所属公寓 id' })
  apartmentId: string;

  @ApiProperty({ description: '所属公寓名称' })
  apartmentName: string;

  @ApiProperty({ description: '楼层', nullable: true })
  floor: number | null;

  @ApiProperty({ description: '面积（㎡）', nullable: true })
  area: number | null;

  @ApiProperty({ description: '目标租金（元/月）', nullable: true })
  targetRent: number | null;
}

/** 房间字典列表查询参数 */
export class ListRoomOptionsQueryDto extends PaginationQueryDto {
  /** 从预订签约时允许选择该笔定金锁定的房间。 */
  @IsOptional()
  @IsUUID()
  bookingId?: string;
  @IsOptional() @IsUUID() transferLeaseId?: string;

  /** 校验指定房间时按 ID 筛选，避免受列表分页影响。 */
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;

  /** 创建租约时传入租期，排除存在影响出租未完成工单的房间。 */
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
