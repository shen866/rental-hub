import dayjs from 'dayjs';
import { BillSource, type Bill } from '../entities/bill.entity';
import { BillCategory, type BillItem } from '../entities/bill-item.entity';

/**
 * 账单名称命名口径（数据模型层唯一事实源，建单与迁移回填共用）：
 * - 周期账单（PERIODIC）：「YYYY-MM 账期」，账期即出账日期所在月；
 * - 退租结算（SETTLEMENT）：「退租结算」，时点性账单无账期概念，日期看出账日期；
 * - 押金账单（DEPOSIT）：取押金条目名（如「房间押金」「钥匙押金」），缺失回退「押金」；
 * - 历史账单（HISTORY）：「历史账单」（存量迁入，仅有累计口径）。
 */
export function billDisplayNameOf(
  bill: Pick<Bill, 'source' | 'billingDate'>,
  depositItemName?: string | null,
): string {
  switch (bill.source) {
    case BillSource.SETTLEMENT:
      return '退租结算';
    case BillSource.HISTORY:
      return '历史账单';
    case BillSource.DEPOSIT:
      return depositItemName ?? '押金';
    default:
      return `${dayjs(bill.billingDate).format('YYYY-MM')} 账期`;
  }
}

/** 从账单条目中取押金条目名（押金账单命名用）；无押金条目返回 null */
export const depositItemNameOf = (
  items: Array<Partial<BillItem>>,
): string | null =>
  items.find((item) => item.category === BillCategory.DEPOSIT)?.name ?? null;
