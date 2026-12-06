import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { CheckoutStatus } from '../../inspections/entities/checkout.entity';

/** 验收单列表查询参数 */
export class ListCheckoutsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(CheckoutStatus)
  status?: CheckoutStatus;

  @IsOptional()
  @IsUUID()
  leaseId?: string;

  @IsOptional()
  @IsUUID()
  masterLeaseId?: string;
}
