import { dateKeyOf } from '../../../common/utils/date.util';
import type { LeaseRentChangeRecord } from './lease.entity';

type ContractFee = { name: string; amount: number };

/** 整个出账周期采用该出账日已生效的合同内费用。 */
export function leaseFeesOn(
  fees: ContractFee[],
  changes: LeaseRentChangeRecord[],
  date: Date | string,
) {
  return (
    changes.findLast(
      (change) => change.fees && change.effectiveDate <= dateKeyOf(date),
    )?.fees ?? fees
  );
}
