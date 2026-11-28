import { DepositType } from '../../leases/entities/deposit.entity';
import { startOfDay } from '../../../common/utils/date.util';
import { Bill } from '../entities/bill.entity';
import { BillCategory } from '../entities/receivable.types';

const COLLECTION_PRIORITY: Record<BillCategory, number> = {
  RENT: 0,
  FEE: 1,
  UTILITY: 2,
  REPAIR: 3,
  OTHER: 4,
  DEPOSIT: 5,
};

/** 合并收款按账期从旧到新，同期先费用后押金，押金优先房间再钥匙。 */
export function compareReceivables(left: Bill, right: Bill): number {
  const period =
    startOfDay(left.dueDate ?? left.billingCycleStart).valueOf() -
    startOfDay(right.dueDate ?? right.billingCycleStart).valueOf();
  if (period) return period;
  const priority =
    COLLECTION_PRIORITY[left.category] - COLLECTION_PRIORITY[right.category];
  if (priority) return priority;
  if (
    left.category === BillCategory.DEPOSIT &&
    left.depositType !== right.depositType
  ) {
    if (left.depositType === DepositType.ROOM) return -1;
    if (right.depositType === DepositType.ROOM) return 1;
  }
  return left.id.localeCompare(right.id);
}
