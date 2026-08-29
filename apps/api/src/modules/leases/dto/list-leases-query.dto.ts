import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQuery } from '../../../common/dto/pagination-query.dto';
import { LeaseStatus } from '../entities/lease.entity';

/** 租约列表查询条件 */
export class ListLeasesQueryDto extends PaginationQuery {
  @IsOptional()
  @IsEnum(LeaseStatus)
  status?: LeaseStatus;

  @IsOptional()
  @IsUUID()
  roomId?: string;
}
