import dayjs from 'dayjs';
import { BillSource, type Bill } from '../entities/bill.entity';
import { BillCategory, type BillItem } from '../entities/bill-item.entity';

/** 账单命名输入：来源 + 出账日期 + 归属场所 + 周期（可选，缺失按各来源兜底） */
export type BillNamingInput = Pick<Bill, 'source' | 'billingDate'> & {
  /** 归属公寓名（与房间号同时存在时写入名称） */
  apartmentName?: string | null;
  /** 归属房间号（与公寓名同时存在时写入名称） */
  roomNo?: string | null;
  /** 周期账单的费用覆盖区间起点（缺省按出账日期所在月） */
  periodStart?: Date | null;
  /** 周期账单的费用覆盖区间终点 */
  periodEnd?: Date | null;
  /** 押金条目名（押金账单命名用） */
  depositItemName?: string | null;
};

/** 周期段文案：单月「YYYY-MM」，跨月「YYYY-MM~YYYY-MM」 */
const billingPeriodText = (
  billingDate: Date,
  periodStart?: Date | null,
  periodEnd?: Date | null,
): string => {
  const start = periodStart ? dayjs(periodStart) : dayjs(billingDate);
  const end = periodEnd ? dayjs(periodEnd) : start;
  const startMonth = start.format('YYYY-MM');
  const endMonth = end.format('YYYY-MM');
  return startMonth === endMonth ? startMonth : `${startMonth}~${endMonth}`;
};

/**
 * 账单名称命名口径（数据模型层唯一事实源，建单与迁移回填共用）：
 * 名称 = 归属场所 + 核心名，让用户看到名称即可定位——「阳光公寓 302 · 2026-09 账期」。
 * - 首期账单（INITIAL）：「首期账单」；
 * - 周期账单（PERIODIC）：「YYYY-MM 账期」，跨月周期「YYYY-MM~YYYY-MM 账期」，
 *   覆盖区间取租金条目的费用周期，缺失回退出账日期所在月；
 * - 退租结算（SETTLEMENT）：「退租结算」，时点性账单无账期概念，日期看出账日期；
 * - 押金账单（DEPOSIT）：取押金条目名（如「房间押金」「钥匙押金」），缺失回退「押金」；
 * - 外部导入（HISTORY）：「外部导入账单」（存量迁入，仅有累计口径）。
 * 公寓名与房间号为建单时快照，后续改名不回写账单名称。
 */
export function billDisplayNameOf(input: BillNamingInput): string {
  const core =
    input.source === BillSource.EXTRA
      ? '合同外费用'
      : input.source === BillSource.SETTLEMENT
        ? '退租结算'
        : input.source === BillSource.HISTORY
          ? '外部导入账单'
          : input.source === BillSource.INITIAL
            ? '首期账单'
            : input.source === BillSource.DEPOSIT
              ? (input.depositItemName ?? '押金')
              : `${billingPeriodText(input.billingDate, input.periodStart, input.periodEnd)} 账期`;
  const place =
    input.apartmentName && input.roomNo
      ? `${input.apartmentName} ${input.roomNo} · `
      : '';
  return `${place}${core}`;
}

/** 从账单条目中取押金条目名（押金账单命名用）；无押金条目返回 null */
export const depositItemNameOf = (
  items: Array<Partial<BillItem>>,
): string | null =>
  items.find((item) => item.category === BillCategory.DEPOSIT)?.name ?? null;
