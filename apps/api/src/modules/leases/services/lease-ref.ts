import type { EntityManager } from 'typeorm';
import { Lease } from '../entities/lease.entity';

/** 租约编号前缀：系统签约与历史迁入共用同一序列 */
export const LEASE_REF_PREFIX = 'ZL';

/** 编号序号位宽，不足补零（ZL0001） */
export const LEASE_REF_PAD = 4;

/** 编号分配的咨询锁键：同事务内取号防并发重号（与导入锁键错开） */
export const LEASE_REF_LOCK_KEY = 1789800000;

/** 按序号格式化租约编号 */
export const formatLeaseRef = (number: number): string =>
  `${LEASE_REF_PREFIX}${String(number).padStart(LEASE_REF_PAD, '0')}`;

/** 解析本系统生成的 ZL 编号为序号；历史外部编号返回 null */
export const leaseRefNumber = (ref: string): number | null => {
  if (!ref.startsWith(LEASE_REF_PREFIX)) return null;
  const number = Number(ref.slice(LEASE_REF_PREFIX.length));
  return Number.isInteger(number) && number > 0 ? number : null;
};

/** 分配最小可用编号：跳过已占用（含迁入的历史外部 ZL 形态编号） */
export const nextLeaseRef = (used: Iterable<string>): string => {
  const numbers = new Set(
    [...used]
      .map(leaseRefNumber)
      .filter((number): number is number => number !== null),
  );
  let number = 1;
  while (numbers.has(number)) number += 1;
  return formatLeaseRef(number);
};

/**
 * 事务内分配租约编号：咨询锁串行化取号，扫描在用编号取最小空缺。
 * 调用方必须把返回值写入同一事务内的租约，锁随事务提交释放。
 */
export const allocateLeaseRef = async (
  manager: EntityManager,
): Promise<string> => {
  await manager.query('SELECT pg_advisory_xact_lock($1)', [LEASE_REF_LOCK_KEY]);
  const leases = await manager.getRepository(Lease).find({
    select: { ref: true },
  });
  return nextLeaseRef(leases.map((lease) => lease.ref));
};
