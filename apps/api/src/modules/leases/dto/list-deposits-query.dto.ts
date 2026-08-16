import { IsEnum, IsOptional } from 'class-validator';
import { DepositStatus } from '../entities/deposit.entity';

/** 押金台账列表查询参数 */
export class ListDepositsQueryDto {
  @IsOptional()
  @IsEnum(DepositStatus)
  status?: DepositStatus;
}
