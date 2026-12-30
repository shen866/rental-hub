import type { WorkOrderDto } from './generated/models';

export const workOrderTypeLabels = {
  REPAIR: '维修',
  CLEANING: '保洁',
  RENOVATION: '装修',
} satisfies Record<WorkOrderDto['type'], string>;

export const workOrderStatusLabels = {
  IN_PROGRESS: '执行中',
  PENDING_ACCEPTANCE: '待验收',
  COMPLETED: '已完成',
} satisfies Record<WorkOrderDto['status'], string>;

export const workOrderTypeOptions = [
  { value: 'REPAIR', label: workOrderTypeLabels.REPAIR },
  { value: 'CLEANING', label: workOrderTypeLabels.CLEANING },
  { value: 'RENOVATION', label: workOrderTypeLabels.RENOVATION },
] satisfies { value: WorkOrderDto['type']; label: string }[];
