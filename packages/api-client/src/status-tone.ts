import type {
  ApartmentStatus,
  BillStatus,
  BillConfirmation,
  CheckoutStatus,
  DepositStatus,
  ExpenseStatus,
  ImportBatchStatus,
  ImportHandoverStateDtoManagementStatus,
  LeaseStatus,
  LeaseDetailResponseDtoStatus,
  MasterLeaseStatus,
  MasterLeaseTerminationStepDtoStatus,
  MeterReadingTaskDtoReadingStatus,
  OutboxEventStatus,
  RoomStatus,
  RoomRentalStatus,
  RoomMaintenanceStatus,
  SettlementStatus,
  WorkOrderDtoStatus,
} from './generated/models';

type ObjectStatus =
  | ApartmentStatus
  | BillStatus
  | BillConfirmation
  | CheckoutStatus
  | DepositStatus
  | ExpenseStatus
  | ImportBatchStatus
  | ImportHandoverStateDtoManagementStatus
  | LeaseStatus
  | LeaseDetailResponseDtoStatus
  | MasterLeaseStatus
  | MasterLeaseTerminationStepDtoStatus
  | MeterReadingTaskDtoReadingStatus
  | OutboxEventStatus
  | RoomStatus
  | RoomRentalStatus
  | RoomMaintenanceStatus
  | SettlementStatus
  | WorkOrderDtoStatus
  | 'TERMINATING'
  | 'FOLLOWING'
  | 'ENABLED'
  | 'DISABLED'
  | 'REVERSED';

/** 绿：正常或完成；蓝：进行中；琥珀：等待处理；红：异常或逾期；灰：空闲或失效。 */
const tones = {
  ACTIVE: 'success',
  OPERATING: 'success',
  OCCUPIED: 'success',
  RENTED: 'success',
  PAID: 'success',
  READ: 'success',
  COMPLETED: 'success',
  SETTLED: 'success',
  REFUNDED: 'success',
  DEDUCTED: 'success',
  HANDED_OVER: 'success',
  RENEWED: 'success',
  SUCCEEDED: 'success',
  CONFIRMED: 'success',
  DISPATCHED: 'success',
  MANAGED: 'success',
  ENABLED: 'success',
  IN_PROGRESS: 'processing',
  RENEWING: 'processing',
  PREPARING: 'processing',
  RUNNING: 'processing',
  TERMINATING: 'processing',
  FOLLOWING: 'processing',
  PENDING: 'warning',
  PENDING_START: 'warning',
  PENDING_PAYMENT: 'warning',
  PENDING_ACCEPTANCE: 'warning',
  UNVERIFIED: 'warning',
  UNPAID: 'warning',
  PARTIAL: 'warning',
  REFUND_PENDING: 'warning',
  INSPECTED: 'warning',
  MAINTENANCE: 'warning',
  EXPIRED: 'warning',
  STAGED: 'warning',
  MISSING_READING: 'warning',
  INVALID: 'error',
  INVALID_READING: 'error',
  OVERDUE: 'error',
  FAILED: 'error',
  MISSING_INITIAL: 'error',
  PENDING_CHECKOUT: 'error',
  WRITTEN_OFF: 'error',
  DRAFT: 'default',
  CLOSED: 'default',
  VOID: 'default',
  TERMINATED: 'default',
  TERMINATED_EARLY: 'default',
  EXITED: 'default',
  NONE: 'default',
  UNRENTED: 'default',
  VACANT: 'default',
  SKIPPED: 'default',
  DISABLED: 'default',
  REVERSED: 'default',
} as const satisfies Record<
  ObjectStatus,
  'success' | 'processing' | 'warning' | 'error' | 'default'
>;

/** 未识别的状态保留原文，以中性色展示。 */
export function statusTone(status: string) {
  return Object.hasOwn(tones, status)
    ? tones[status as ObjectStatus]
    : 'default';
}
