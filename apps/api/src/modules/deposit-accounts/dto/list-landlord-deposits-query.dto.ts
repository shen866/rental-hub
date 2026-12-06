import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { LandlordDepositStatus } from '../entities/landlord-deposit.entity';

/** 付房东押金台账列表查询参数 */
export class ListLandlordDepositsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(LandlordDepositStatus)
  status?: LandlordDepositStatus;
}
