import dayjs from 'dayjs';
import { formatAmount } from './format';

/** 检测是否提前退租：退租日期早于租约/合同结束日（结构类型，列表 Checkout 与详情快照通用） */
export function isEarlyTermination(checkout: {
  terminateDate?: string | null;
  lease?: {
    endDate: string | null;
    originalEndDate?: string | null;
    signedEndDate?: string | null;
  } | null;
  settlement?: {
    isEarly?: boolean | null;
    liabilityEndDate?: string | null;
  } | null;
  masterLease?: { endDate: string } | null;
}): boolean {
  if (checkout.settlement?.isEarly != null) return checkout.settlement.isEarly;
  const end =
    checkout.settlement?.liabilityEndDate ??
    (checkout.lease ? leaseLiabilityEndDate(checkout.lease) : undefined) ??
    checkout.masterLease?.endDate;
  if (!end || !checkout.terminateDate) return false;
  return dayjs(checkout.terminateDate).isBefore(dayjs(end), 'day');
}

/** 退租发起方式：提前退租时由操作者明确选择。 */
export const TERMINATION_REASON_OPTIONS = [
  { value: 'TENANT', label: '租客单方提出退租' },
  { value: 'LANDLORD', label: '房东单方提出退租' },
  { value: 'MUTUAL', label: '双方协商退租' },
];

export function terminationReasonLabel(reason?: string | null) {
  return (
    TERMINATION_REASON_OPTIONS.find((option) => option.value === reason)
      ?.label ?? '未记录'
  );
}

/** 按退租时点和发起方式展示责任；金额基数为合同房租押金。 */
export function terminationLiabilityDescription(
  isEarly: boolean,
  reason: string | undefined,
  depositAmount: number,
) {
  if (!isEarly)
    return '到期当天、到期后及自动续租期退租均不构成违约，押金正常退付。';
  switch (reason) {
    case 'TENANT':
      return `租客单方退租：应付违约金 ${formatAmount(depositAmount)} 元（合同房租押金等额），计入结算账单并在轧差中从应退押金扣减。`;
    case 'LANDLORD':
      return `房东单方退租：除正常退付押金外，房东另应赔偿租客 ${formatAmount(depositAmount)} 元（合同房租押金等额），计入结算账单轧差。`;
    case 'MUTUAL':
      return '双方协商退租：双方均无违约金，押金正常退付。';
    default:
      return '请选择退租发起方式，以确定违约责任；违约金按合同房租押金计算，不含钥匙押金。';
  }
}

export type SettlementProgress = {
  label: string;
  tone: 'green' | 'amber' | 'blue' | 'gray';
};

/** 结算账单视图（账单详情 DTO 的结构子集，收付状态与轧差明细展示用） */
export interface SettlementBillView {
  id: string;
  status: string;
  totalAmount: number;
  paidAmount: number;
  items?: Array<{ id: string; name: string; amount: number }>;
}

/**
 * 结算收付进度（退房结算列表与详情共用口径）：
 * 作废/待结算看验收单状态；已结算按结算账单推导真实收付状态。
 */
export function settlementProgress(
  checkoutStatus: string,
  bill: { status: string; totalAmount: number } | null | undefined,
): SettlementProgress {
  if (checkoutStatus === 'VOID') return { label: '已作废', tone: 'gray' };
  if (checkoutStatus === 'INSPECTED') return { label: '待结算', tone: 'blue' };
  if (!bill) return { label: '已结算', tone: 'green' };
  if (bill.status === 'PAID') return { label: '已结清', tone: 'green' };
  if (bill.totalAmount > 0) return { label: '待补收', tone: 'amber' };
  if (bill.totalAmount < 0) return { label: '待退付', tone: 'amber' };
  return { label: '已结清', tone: 'green' };
}

/** 保留原约与续约后的固定期承诺，用最晚到期日判断解约责任。 */
export function leaseLiabilityEndDate(lease: {
  endDate?: string | null;
  originalEndDate?: string | null;
  signedEndDate?: string | null;
}) {
  return [lease.endDate, lease.originalEndDate, lease.signedEndDate]
    .filter((date): date is string => date != null)
    .map((date) => date.slice(0, 10))
    .sort()
    .at(-1);
}
