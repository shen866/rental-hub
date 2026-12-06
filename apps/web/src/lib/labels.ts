import type {
  DepositStatus,
  ExpenseStatus,
  LandlordDepositDetailDtoStatus,
} from '@rental-hub/api-client';

export const apartmentStatusLabels: Record<string, string> = {
  PREPARING: '筹备中',
  OPERATING: '经营中',
  PENDING: '待处理',
  CLOSED: '已结束承包',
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
  PENDING_CHECKOUT: '到期未退房',
  TRANSFER_OUT: '换房待交接',
  PENDING_START: '待生效',
  HANDED_OVER: '已交割',
  TERMINATED: '已解约',
  RENEWING: '续约中',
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
