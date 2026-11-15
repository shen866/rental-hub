import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { LeaseContractStatus } from './lease-response.dto';

/** 租约列表查询条件 */
export class ListLeasesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(LeaseContractStatus)
  status?: LeaseContractStatus;

  @IsOptional()
  @IsUUID()
  roomId?: string;
}
