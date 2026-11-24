import { IntersectionType, OmitType } from '@nestjs/swagger';
import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsUUID,
  Min,
} from 'class-validator';
import { SettleCheckoutDto } from '../../checkouts';
import { RenewLeaseDto } from './renew-lease.dto';

export class TransferLeaseDto extends IntersectionType(
  SettleCheckoutDto,
  OmitType(RenewLeaseDto, ['endDate'] as const),
) {
  /** 原房退租日，缺省为当天。 */
  @IsOptional()
  @IsDateString()
  terminateDate?: string;

  @IsUUID()
  targetRoomId: string;

  @IsDateString()
  newEndDate: string;

  /** 新约房租押金，低于已结转余额时取结转额。 */
  roomDepositAmount?: number;

  /** 双方协商的换房费用（元），计入原房结算。缺省或为零时不收费。 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  transferFeeAmount?: number;
}
