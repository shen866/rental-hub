import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQuery } from '../../../common/dto/pagination-query.dto';
import { MasterLeaseStatus } from '../entities/master-lease.entity';

/** 拿房合同列表查询参数 */
export class ListMasterLeasesQueryDto extends PaginationQuery {
  @IsOptional()
  @IsEnum(MasterLeaseStatus)
  status?: MasterLeaseStatus;

  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  @IsOptional()
  @IsUUID()
  landlordId?: string;
}
