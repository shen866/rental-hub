import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { LeaseStatus } from '../entities/lease.entity';

/** 租约列表查询条件 */
export class ListLeasesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(LeaseStatus)
  status?: LeaseStatus;

  @IsOptional()
  @IsUUID()
  roomId?: string;
}
