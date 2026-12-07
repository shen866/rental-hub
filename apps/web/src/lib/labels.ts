import type {
  DepositStatus,
  ExpenseStatus,
  LandlordDepositDetailDtoStatus,
} from '@rental-hub/api-client';

export const apartmentStatusLabels: Record<string, string> = {
  PREPARING: '待经营',
  OPERATING: '经营中',
  CLOSED: '已退出',
};

export const roomStatusLabels: Record<string, string> = {
  PENDING_START: '待生效',
  VACANT: '空置',
  OCCUPIED: '已出租',
  PENDING_MOVE_IN: '待入住',
  PENDING_MOVE_OUT: '待退房',
  EXITED: '已退出',
};

export const billStatusLabels: Record<string, string> = {
  UNVERIFIED: '待确认',
  UNPAID: '待收款',
  PARTIAL: '部分收款',
  PENDING: '待抄表',
  REFUND_PENDING: '待退款',
  PAID: '已结清',
  VOID: '已作废',
  WRITTEN_OFF: '已核销',
};

export const leaseStatusLabels: Record<string, string> = {
  ACTIVE: '已生效',
  TERMINATED: '已解约',
  EXPIRED: '已到期',
};

export const checkoutStatusLabels: Record<string, string> = {
  INSPECTED: '待结算',
  SETTLED: '已结算',
  VOID: '已作废',
};

export const paymentMethodLabels: Record<string, string> = {
  CASH: '现金',
  WECHAT: '微信',
  ALIPAY: '支付宝',
  BANK_TRANSFER: '银行转账',
  OTHER: '其他',
};

export const rentCycleLabels: Record<string, string> = {
  MONTHLY: '月付',
  QUARTERLY: '季付',
  SEMI_ANNUAL: '半年付',
  YEARLY: '年付',
};

export const contractRentCycleOptions = [
  { label: rentCycleLabels.MONTHLY, value: 'MONTHLY' },
  { label: rentCycleLabels.QUARTERLY, value: 'QUARTERLY' },
  { label: rentCycleLabels.YEARLY, value: 'YEARLY' },
] as const;

export const masterLeasePerformanceLabels = {
  AWAITING_TAKEOVER: '待接管',
  OPERATING: '经营中',
  ENDED: '履约已结束',
};
export const masterLeaseExitLabels = {
  NONE: '无办理',
  PENDING: '待交接',
  CLEARING: '清退中',
  COMPLETED: '已办结',
};
export const masterLeaseExitMethods = {
  RETURN: '交还房东',
  HANDOVER: '带租约交割',
};
export const masterLeaseStatusLabels: Record<string, string> = {
  ACTIVE: '生效',
  EXPIRED: '到期',
  TERMINATED: '终止',
};

export const expenseStatusLabels: Record<ExpenseStatus, string> = {
  UNPAID: '待付款',
  REFUND_PENDING: '待追回',
  PAID: '已付清',
  VOID: '已作废',
};

export const landlordDepositStatusLabels: Record<
  LandlordDepositDetailDtoStatus,
  string
> = {
  UNPAID: '待付款',
  PARTIAL: '部分已付',
  PAID: '已付清',
  REFUNDED: '已回收',
  DEDUCTED: '已扣减',
};

export const tenantDepositStatusLabels: Record<DepositStatus, string> = {
  UNPAID: '未收',
  PARTIAL: '部分已收',
  PAID: '已收',
  REFUNDED: '已退还',
  DEDUCTED: '已抵扣',
};
