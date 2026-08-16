import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { MasterLeaseStatus } from '../entities/master-lease.entity';

/** 拿房合同列表查询参数 */
export class ListMasterLeasesQueryDto {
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
