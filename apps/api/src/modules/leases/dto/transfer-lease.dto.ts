import { IntersectionType, OmitType } from '@nestjs/swagger';
import { IsDateString, IsUUID } from 'class-validator';
import { TerminateLeaseDto } from '../../checkouts';
import { RenewLeaseDto } from './renew-lease.dto';

export class TransferLeaseDto extends IntersectionType(
  OmitType(TerminateLeaseDto, ['initiateOnly'] as const),
  OmitType(RenewLeaseDto, ['endDate', 'targetRoomId', 'startDate'] as const),
) {
  @IsUUID()
  targetRoomId: string;

  @IsDateString()
  newEndDate: string;
}
