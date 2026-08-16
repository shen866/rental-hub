import { IsEnum, IsOptional } from 'class-validator';
import { LandlordDepositStatus } from '../entities/landlord-deposit.entity';

/** 付房东押金台账列表查询参数 */
export class ListLandlordDepositsQueryDto {
  @IsOptional()
  @IsEnum(LandlordDepositStatus)
  status?: LandlordDepositStatus;
}
