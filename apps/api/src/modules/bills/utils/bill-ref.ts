import dayjs from 'dayjs';
import { Like, type EntityManager } from 'typeorm';
import { Bill } from '../entities/bill.entity';

/** 账单编号前缀：ZD + 出账年月 + 序号（系统建单与迁移回填共用同一序列） */
export const BILL_REF_PREFIX = 'ZD';

/** 编号序号位宽，不足补零（ZD2026090001） */
export const BILL_REF_SEQUENCE_PAD = 4;

/** 编号分配的咨询锁键：同事务内取号防并发重号（与租约编号锁键错开） */
export const BILL_REF_LOCK_KEY = 1789800010;

/** 编号月份段格式（YYYYMM） */
const BILL_REF_MONTH_FORMAT = 'YYYYMM';

/** 编号形态：ZD + 6 位年月 + 序号 */
const BILL_REF_PATTERN = /^ZD(\d{6})(\d+)$/;

/** 按出账月份段与序号格式化账单编号 */
export const formatBillRef = (month: string, number: number): string =>
  `${BILL_REF_PREFIX}${month}${String(number).padStart(BILL_REF_SEQUENCE_PAD, '0')}`;

/** 解析编号的月份段；非本系统形态的外部编号返回 null */
export const billRefMonthOf = (ref: string): string | null =>
  BILL_REF_PATTERN.exec(ref)?.[1] ?? null;

/** 分配指定出账月份内最小可用序号：跳过同月已占用编号 */
export const nextBillRef = (used: Iterable<string>, month: string): string => {
  const numbers = new Set(
    [...used].flatMap((ref) => {
      const match = BILL_REF_PATTERN.exec(ref);
      return match && match[1] === month ? [Number(match[2])] : [];
    }),
  );
  let number = 1;
  while (numbers.has(number)) number += 1;
  return formatBillRef(month, number);
};

/**
 * 事务内分配账单编号：咨询锁串行化取号，扫描同出账月份在用编号取最小空缺。
 * 调用方必须把返回值写入同一事务内的账单，锁随事务提交释放。
 */
export const allocateBillRef = async (
  manager: EntityManager,
  billingDate: Date,
): Promise<string> => {
  await manager.query('SELECT pg_advisory_xact_lock($1)', [BILL_REF_LOCK_KEY]);
  const month = dayjs(billingDate).format(BILL_REF_MONTH_FORMAT);
  const bills = await manager.getRepository(Bill).find({
    select: { ref: true },
    where: { ref: Like(`${BILL_REF_PREFIX}${month}%`) },
  });
  return nextBillRef(
    bills.map((bill) => bill.ref),
    month,
  );
};
