import { IsDateString, IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

/** 付款记录列表查询参数 */
export class ListDisbursementsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  /** 付款时间起始日（含当天） */
  @IsOptional()
  @IsDateString()
  paidFrom?: string;

  /** 付款时间截止日（含当天） */
  @IsOptional()
  @IsDateString()
  paidTo?: string;
}
