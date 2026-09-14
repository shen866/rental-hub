import { createHash } from 'node:crypto';
import { isUUID } from 'class-validator';
import type { HistoryParseResult } from '../types/history-row.type';

/** 内容指纹不包含工作表行号，移动记录不会改变来源身份。 */
export function historyFingerprint(value: object): string {
  return createHash('sha256')
    .update(
      JSON.stringify(value, (key, item: unknown) =>
        key === 'rowNumber' ? undefined : item,
      ),
    )
    .digest('hex');
}

/** 预览/确认共享的上下文依赖范围（从文件行提取，供 contextHash 圈定快照） */
export type ImportContextScope = {
  /** 文件引用的公寓名（小写去重；导入器按不区分大小写精确匹配） */
  apartmentNames: string[];
  /** 文件引用的房间号（原样去重；导入器按区分大小写的「公寓 + 房号」精确匹配） */
  roomNos: string[];
  /** 文件以 UUID 引用的系统租约 id（去重；非 UUID 的编号只匹配本来源导入记录） */
  leaseRefIds: string[];
};

/**
 * 提取批次真正依赖的外部数据范围：执行路径只按公寓名/房号匹配资源、
 * 按来源编号复用导入记录、按 UUID 回填系统租约（bills/readings/模板接续）。
 * 范围之外的经营变动与该批次无关，不应使预览失效。
 */
export function importContextScope(
  parsed: HistoryParseResult,
): ImportContextScope {
  const apartmentNames = new Set<string>();
  const roomNos = new Set<string>();
  const leaseRefIds = new Set<string>();
  for (const row of [...parsed.leases, ...parsed.bills, ...parsed.readings]) {
    const apartmentName = row.apartmentName?.trim().toLowerCase();
    if (apartmentName) apartmentNames.add(apartmentName);
    const roomNo = (row as { roomNo?: string }).roomNo?.trim();
    if (roomNo) roomNos.add(roomNo);
    const leaseRef = row.leaseRef?.trim();
    if (leaseRef && isUUID(leaseRef)) leaseRefIds.add(leaseRef);
  }
  return {
    apartmentNames: [...apartmentNames],
    roomNos: [...roomNos],
    leaseRefIds: [...leaseRefIds],
  };
}

export const emptyStats = (): Record<string, number> => ({
  rooms: 0,
  tenants: 0,
  leases: 0,
  bills: 0,
  meterReadings: 0,
  deposits: 0,
  skipped: 0,
  totalAmount: 0,
  openingPaid: 0,
  reduction: 0,
  outstanding: 0,
  unverified: 0,
  depositBalance: 0,
  awaitingHandover: 0,
});
