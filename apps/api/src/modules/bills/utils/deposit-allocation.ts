import { addMoney, subMoney } from '../../../common/utils/money.util';
import { BillCategory, BillItem } from '../entities/bill-item.entity';

/**
 * 账单实收在押金条目间的分摊：实收先覆盖非押金条目（房租/费用/水电），
 * 余额按条目顺序（房间押金在前）依次填充押金条目、以条目金额封顶。
 * 首期合并押金与存量独立押金账单共用本口径，保证押金台账实收可复算。
 */
export const allocateDepositShares = (
  items: Array<Pick<BillItem, 'id' | 'category' | 'amount'>>,
  netPaidAmount: number,
): Map<string, number> => {
  const depositItems = items.filter(
    (item) => item.category === BillCategory.DEPOSIT,
  );
  const shares = new Map<string, number>();
  if (depositItems.length === 0) return shares;
  const nonDepositTotal = addMoney(
    ...items
      .filter((item) => item.category !== BillCategory.DEPOSIT)
      .map((item) => item.amount),
  );
  let pool = Math.max(0, subMoney(netPaidAmount, nonDepositTotal));
  for (const item of depositItems) {
    const share = Math.min(Math.max(pool, 0), item.amount);
    shares.set(item.id, share);
    pool = subMoney(pool, share);
  }
  return shares;
};
