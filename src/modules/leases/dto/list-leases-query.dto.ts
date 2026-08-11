import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { LeaseStatus } from '../entities/lease.entity';

/** 租约列表查询条件 */
export class ListLeasesQueryDto {
  @IsOptional()
  @IsEnum(LeaseStatus)
  status?: LeaseStatus;

  @IsOptional()
  @IsUUID()
  roomId?: string;
}
