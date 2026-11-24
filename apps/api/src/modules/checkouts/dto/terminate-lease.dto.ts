import { IsDateString, IsEnum, IsOptional } from 'class-validator';
import { TerminationReason } from '../../../shared/termination-reason.enum';
import { SettleCheckoutDto } from './settle-checkout.dto';

/** 一次性验收、结清并终止租约的请求。 */
export class TerminateLeaseDto extends SettleCheckoutDto {
  /** 提前退租时用于判断违约金或赔偿。 */
  @IsOptional()
  @IsEnum(TerminationReason)
  terminationReason?: TerminationReason | null;

  /** 退租日（缺省今天，YYYY-MM-DD）。 */
  @IsOptional()
  @IsDateString()
  terminateDate?: string;
}
