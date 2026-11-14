export const apartmentStatusLabels: Record<string, string> = {
  DRAFT: '评估中',
  PENDING_DELIVERY: '筹备中',
  DELIVERY_OVERDUE: '筹备中',
  DELIVERED: '经营中',
  TERMINATED: '已终止',
};

export const roomStatusLabels: Record<string, string> = {
  PENDING_HANDOVER: '待收房',
  VACANT: '空置',
  RESERVED: '已预定',
  OCCUPIED: '已租',
  PREPARING: '退租处理中',
  RENOVATING: '装修中',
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
  DRAFT: '草稿',
  PENDING_PAYMENT: '待首款',
  ACTIVE: '履约中',
  TERMINATING: '退租中',
  TERMINATED: '已退租',
  TERMINATED_EARLY: '提前退租',
  EXPIRED: '已到期',
  RENEWED: '已续租',
  VOID: '已作废',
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
