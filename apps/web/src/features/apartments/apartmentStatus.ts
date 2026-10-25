const APARTMENT_STATUS_TEXT = {
  DRAFT: '待签约',
  PENDING_DELIVERY: '待交付',
  DELIVERY_OVERDUE: '交付逾期',
  DELIVERED: '已交付',
  TERMINATED: '已终止',
} as const;

const OPERATION_STATUS_TEXT = {
  NORMAL: '正常经营',
  RENOVATING: '装修中',
} as const;

export const apartmentStatusText = (status: string) =>
  APARTMENT_STATUS_TEXT[status as keyof typeof APARTMENT_STATUS_TEXT] ?? status;

export const operationStatusText = (status: string) =>
  OPERATION_STATUS_TEXT[status as keyof typeof OPERATION_STATUS_TEXT] ?? status;
