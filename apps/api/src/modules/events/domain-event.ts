/**
 * 域事件定义（ADR-002）。
 *
 * 域事件表示已经提交的业务事实，供审计、通知、报表等允许稍后处理的下游使用。
 * 事件与业务变更同事务写入 outbox_events 表（OutboxPublisher），由 OutboxDispatcher
 * 轮询投递到进程内 DomainEventBus；必须在请求内完成的跨模块变更仍使用同步服务调用。
 */

/** 首批域事件类型（聚合根变更的事实，落 Outbox） */
export const DomainEventType = {
  /** 租约签约（创建即生效） */
  LeaseSigned: 'lease.signed',
  /** 租约激活（草稿 → 生效，含续租新约生效） */
  LeaseActivated: 'lease.activated',
  /** 租约到期自动续租（固定期限 → 不定期，无固定结束日） */
  LeaseAutoRenewed: 'lease.auto-renewed',
  /** 租约终止（租客侧退租结算完成） */
  LeaseTerminated: 'lease.terminated',
  /** 拿房合同签约（创建即生效） */
  MasterLeaseSigned: 'master-lease.signed',
  /** 账单生成（周期/押金/退租结算/续租补差） */
  BillGenerated: 'bill.generated',
  /** 收付款入账（正额收款，负额退付） */
  PaymentRecorded: 'payment.recorded',
  /** 收款流水冲正（负向红冲流水，原流水留痕 reversedAt/reversedById） */
  PaymentReversed: 'payment.reversed',
  /** 原收款的实际退款（独立退款记录与负向核销） */
  PaymentRefunded: 'payment.refunded',
  DisbursementRecorded: 'disbursement.recorded',
  DisbursementReversed: 'disbursement.reversed',
  /** 退房结算完成（租客侧 / 房东侧） */
  CheckoutSettled: 'checkout.settled',
  /** 押金清算完成（扣款或退还落定） */
  DepositSettled: 'deposit.settled',
  /** 拿房合同终止（含强制清退） */
  MasterLeaseTerminated: 'master-lease.terminated',
  /** 拿房合同到期（定时任务检测到结束日已过，状态转 EXPIRED，占用与合同指针保留） */
  MasterLeaseExpired: 'master-lease.expired',
  /** 公寓交付逾期（定时任务检测到约定交付日到期） */
  ApartmentDeliveryOverdue: 'apartment.delivery-overdue',
} as const;

export type DomainEventType =
  (typeof DomainEventType)[keyof typeof DomainEventType];

/** 聚合类型 */
export const AggregateType = {
  Lease: 'lease',
  MasterLease: 'master-lease',
  Apartment: 'apartment',
  Bill: 'bill',
  Payment: 'payment',
  Disbursement: 'disbursement',
  Checkout: 'checkout',
  Deposit: 'deposit',
} as const;

export type AggregateType = (typeof AggregateType)[keyof typeof AggregateType];

/** 各域事件对应的负载结构；新增或修改事件时必须同步维护此映射。 */
export type DomainEventPayloadMap = {
  [DomainEventType.LeaseSigned]: { leaseId: string };
  [DomainEventType.LeaseActivated]: { leaseId: string };
  [DomainEventType.LeaseAutoRenewed]: { leaseId: string };
  [DomainEventType.LeaseTerminated]: { leaseId: string };
  [DomainEventType.MasterLeaseSigned]: { masterLeaseId: string };
  [DomainEventType.BillGenerated]: { billId: string; leaseId: string };
  [DomainEventType.PaymentRecorded]: {
    paymentId: string;
    billId: string | null;
  };
  [DomainEventType.PaymentReversed]: {
    paymentId: string;
    billId: string | null;
  };
  [DomainEventType.PaymentRefunded]: {
    paymentId: string;
    refundId: string;
    billId: string | null;
  };
  [DomainEventType.DisbursementRecorded]: {
    disbursementId: string;
    expenseId: string;
  };
  [DomainEventType.DisbursementReversed]: {
    disbursementId: string;
    expenseId: string;
  };
  [DomainEventType.CheckoutSettled]: {
    checkoutId: string;
    leaseId?: string | null;
    masterLeaseId?: string | null;
  };
  [DomainEventType.DepositSettled]:
    | { depositId: string; leaseId: string }
    | { depositId: string; masterLeaseId: string };
  [DomainEventType.MasterLeaseTerminated]: { masterLeaseId: string };
  [DomainEventType.MasterLeaseExpired]: { masterLeaseId: string };
  [DomainEventType.ApartmentDeliveryOverdue]: {
    apartmentId: string;
    masterLeaseId: string;
  };
};

export type DomainEventPayload = DomainEventPayloadMap[DomainEventType];

/**
 * 进程内应用事件（非域事实，不入 Outbox；丢失可容忍，触发方幂等可重试）。
 * 用于跨模块的命令式触发，如定时出账。
 */
export const ApplicationEventType = {
  /** 月度自动出账触发（billing/expenses 各自订阅执行生成） */
  MonthlyBillingDue: 'billing.monthly.due',
} as const;

export type ApplicationEventType =
  (typeof ApplicationEventType)[keyof typeof ApplicationEventType];
