import { TerminateLeaseResultDto } from '../../checkouts';
import { RenewLeaseResultDto } from './renew-lease-result.dto';

export class TransferLeaseResultDto {
  checkout: TerminateLeaseResultDto;

  renewal: RenewLeaseResultDto;
}
