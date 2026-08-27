import { IsEnum, IsOptional } from 'class-validator';
import { CheckoutStatus } from '../entities/checkout.entity';

/** 验收单列表查询参数 */
export class ListCheckoutsQueryDto {
  @IsOptional()
  @IsEnum(CheckoutStatus)
  status?: CheckoutStatus;
}
