import { BillCategory, BillItem } from '../entities/bill-item.entity';

type UtilityItemLike = Pick<BillItem, 'category' | 'name'>;

/**
 * 定位账单的水电条目：周期账单为「水费/电费」，退租结算为「水费（尾期实算）/电费（尾期实算）」，
 * 结算单可能只登记了其中一项，故两个条目都可能为空。
 */
export function findUtilityItems<T extends UtilityItemLike>(items: T[]) {
  const utility = items.filter(
    (item) => item.category === BillCategory.UTILITY,
  );
  return {
    waterItem: utility.find((item) => item.name.startsWith('水')),
    powerItem: utility.find((item) => item.name.startsWith('电')),
  };
}
