import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsString, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { LeaseContractStatus } from './lease-response.dto';

export const LeaseListStatus = {
  ...LeaseContractStatus,
  OCCUPIED: 'OCCUPIED',
  CHECKOUT_PLANNED: 'CHECKOUT_PLANNED',
} as const;

type LeaseListStatus = (typeof LeaseListStatus)[keyof typeof LeaseListStatus];

/** 租约列表查询条件 */
export class ListLeasesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @ApiPropertyOptional({ enum: LeaseListStatus })
  @IsEnum(LeaseListStatus)
  status?: LeaseListStatus;

  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  /** 匹配房间号、公寓名称或租客姓名。 */
  @IsOptional()
  @IsString()
  keyword?: string;

  @IsOptional()
  @IsUUID()
  roomId?: string;
}
