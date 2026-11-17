import { useQueryClient } from '@tanstack/react-query';
import {
  getWorkOrdersControllerListQueryKey,
  useWorkOrdersControllerAccept,
  useWorkOrdersControllerComplete,
  useWorkOrdersControllerCreate,
  useWorkOrdersControllerTransfer,
} from './generated/work-orders/work-orders';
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

export const workOrderActions = {
  transfer: '流转负责人',
  complete: '标记完成',
  accept: '验收通过',
} as const;

export type WorkOrderAction = keyof typeof workOrderActions;

export function getWorkOrderAction(status: WorkOrderDto['status']) {
  switch (status) {
    case 'IN_PROGRESS':
      return 'complete';
    case 'PENDING_ACCEPTANCE':
      return 'accept';
    default:
      return undefined;
  }
}

export function canTransferWorkOrder(status: WorkOrderDto['status']) {
  return status !== 'COMPLETED';
}

/** 出租限制或支出变化时，同时更新相关页面的数据。 */
export function useWorkOrderMutations({
  onSuccess,
  onError,
}: {
  onSuccess: (message: string) => void;
  onError: (error: unknown) => void;
}) {
  const queryClient = useQueryClient();
  const refresh = (message: string, order: WorkOrderDto) => {
    const filters =
      order.affectsRental || order.expenseId
        ? {}
        : { queryKey: getWorkOrdersControllerListQueryKey() };
    void queryClient.invalidateQueries(filters);
    onSuccess(message);
  };
  const create = useWorkOrdersControllerCreate({
    mutation: {
      onSuccess: ({ data }) => refresh('工单已登记', data),
      onError,
    },
  });
  const transfer = useWorkOrdersControllerTransfer({
    mutation: {
      onSuccess: ({ data }) => refresh('负责人已更新', data),
      onError,
    },
  });
  const complete = useWorkOrdersControllerComplete({
    mutation: {
      onSuccess: ({ data }) =>
        refresh(
          data.status === 'COMPLETED' ? '工单已完成' : '已完成执行，等待验收',
          data,
        ),
      onError,
    },
  });
  const accept = useWorkOrdersControllerAccept({
    mutation: {
      onSuccess: ({ data }) => refresh('验收通过，工单已完成', data),
      onError,
    },
  });
  return {
    create,
    transfer,
    complete,
    accept,
    pending: [create, transfer, complete, accept].some((m) => m.isPending),
  };
}
