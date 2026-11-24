import { IsDateString, IsEnum, IsOptional } from 'class-validator';
import { TerminationReason } from '../termination-reason.enum';

/** 发起退租时确定退租日期和发起方式，生成待结算验收单。 */
export class TerminateLeaseDto {
  /** 退租日，缺省为当天。 */
  @IsOptional()
  @IsDateString()
  terminateDate?: string;

  /** 提前退租必填：租客单方、房东单方或双方协商。 */
  @IsOptional()
  @IsEnum(TerminationReason)
  terminationReason?: TerminationReason;
}
