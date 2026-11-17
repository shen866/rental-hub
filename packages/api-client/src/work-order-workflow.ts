import { useQueryClient } from '@tanstack/react-query';
import {
  getWorkOrdersControllerListQueryKey,
  useWorkOrdersControllerAssign,
  useWorkOrdersControllerCancel,
  useWorkOrdersControllerComplete,
  useWorkOrdersControllerCreate,
  useWorkOrdersControllerStart,
} from './generated/work-orders/work-orders';
import type { WorkOrderDto } from './generated/models';

export const workOrderTypeLabels = {
  REPAIR: '维修',
  CLEANING: '保洁',
  RENOVATION: '装修',
} satisfies Record<WorkOrderDto['type'], string>;

export const workOrderStatusLabels = {
  REPORTED: '待派单',
  ASSIGNED: '待完工',
  PLANNED: '待开工',
  IN_PROGRESS: '施工中',
  COMPLETED: '已完工',
  CANCELLED: '已取消',
} satisfies Record<WorkOrderDto['status'], string>;

export const workOrderTypeOptions = [
  { value: 'REPAIR', label: workOrderTypeLabels.REPAIR },
  { value: 'CLEANING', label: workOrderTypeLabels.CLEANING },
  { value: 'RENOVATION', label: workOrderTypeLabels.RENOVATION },
] satisfies { value: WorkOrderDto['type']; label: string }[];

export const workOrderActions = {
  assign: '派单',
  start: '确认开工',
  complete: '登记完工',
  cancel: '取消工单',
} as const;

export type WorkOrderAction = keyof typeof workOrderActions;

export function getWorkOrderAction(status: WorkOrderDto['status']) {
  switch (status) {
    case 'REPORTED':
      return 'assign';
    case 'PLANNED':
      return 'start';
    case 'ASSIGNED':
    case 'IN_PROGRESS':
      return 'complete';
    default:
      return undefined;
  }
}

/** 完工出账或施工状态变化时，同时更新相关页面的数据。 */
export function useWorkOrderMutations({
  onSuccess,
  onError,
}: {
  onSuccess: (message: string) => void;
  onError: (error: unknown) => void;
}) {
  const queryClient = useQueryClient();
  const refresh =
    (message: string, affectsAvailability = false) =>
    ({ data: order }: { data: WorkOrderDto }) => {
      const refreshRelated =
        (affectsAvailability && order.type === 'RENOVATION') ||
        !!order.billId ||
        !!order.expenseId;
      const filters = refreshRelated
        ? {}
        : { queryKey: getWorkOrdersControllerListQueryKey() };
      void queryClient.invalidateQueries(filters);
      onSuccess(message);
    };
  const create = useWorkOrdersControllerCreate({
    mutation: { onSuccess: refresh('工单已登记'), onError },
  });
  const assign = useWorkOrdersControllerAssign({
    mutation: { onSuccess: refresh('已派单'), onError },
  });
  const start = useWorkOrdersControllerStart({
    mutation: { onSuccess: refresh('已开工', true), onError },
  });
  const complete = useWorkOrdersControllerComplete({
    mutation: { onSuccess: refresh('已完工', true), onError },
  });
  const cancel = useWorkOrdersControllerCancel({
    mutation: { onSuccess: refresh('工单已取消', true), onError },
  });
  return {
    create,
    assign,
    start,
    complete,
    cancel,
    pending: [create, assign, start, complete, cancel].some((m) => m.isPending),
  };
}
