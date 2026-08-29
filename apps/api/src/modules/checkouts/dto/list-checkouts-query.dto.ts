import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQuery } from '../../../common/dto/pagination-query.dto';
import { CheckoutStatus } from '../entities/checkout.entity';

/** 验收单列表查询参数 */
export class ListCheckoutsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsEnum(CheckoutStatus)
  status?: CheckoutStatus;
}
