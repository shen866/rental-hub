import dayjs from 'dayjs';

/** 检测是否提前退租：退租日期早于租约/合同结束日（结构类型，列表 Checkout 与详情快照通用） */
export function isEarlyTermination(checkout: {
  terminateDate?: string | null;
  lease?: { endDate: string | null } | null;
  masterLease?: { endDate: string } | null;
}): boolean {
  const end = checkout.lease?.endDate ?? checkout.masterLease?.endDate;
  if (!end || !checkout.terminateDate) return false;
  return dayjs(checkout.terminateDate).isBefore(dayjs(end), 'day');
}
