import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { PaymentMethod } from '../../../shared/payment-method.enum';

/** 收款记录列表查询参数 */
export class ListPaymentsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() paymentId?: string;
  /** 按原收款请求号核对交易结果。 */
  @IsOptional()
  @IsUUID()
  requestId?: string;

  /** 所属公寓 ID */
  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  /** 收款时间起始日（含当天） */
  @IsOptional()
  @IsDateString()
  paidFrom?: string;

  /** 收款时间截止日（含当天） */
  @IsOptional()
  @IsDateString()
  paidTo?: string;
}
