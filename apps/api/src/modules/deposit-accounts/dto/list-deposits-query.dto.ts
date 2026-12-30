import { IsBooleanString, IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { DepositStatus } from '../entities/deposit.entity';

/** 押金台账列表查询参数 */
export class ListDepositsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsBooleanString() heldKeys?: string;
  @IsOptional()
  @IsEnum(DepositStatus)
  status?: DepositStatus;
}
