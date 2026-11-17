import { WorkOrderDto } from './dto/work-order.dto';
import { WorkOrder, WorkOrderType } from './entities/work-order.entity';

const feeNames: Record<WorkOrderType, string> = {
  [WorkOrderType.REPAIR]: '维修费',
  [WorkOrderType.CLEANING]: '保洁费',
  [WorkOrderType.RENOVATION]: '装修费',
};

/** 列表和操作响应只返回显示工单所需的位置、负责人及验收信息。 */
export function toWorkOrderDto(
  order: WorkOrder,
  createdByName = '未知成员',
): WorkOrderDto {
  return {
    id: order.id,
    apartmentId: order.apartmentId,
    apartment: { id: order.apartment.id, name: order.apartment.name },
    rooms: order.rooms
      .map(({ id, roomNo }) => ({ id, roomNo }))
      .sort((a, b) =>
        a.roomNo.localeCompare(b.roomNo, 'zh-CN', { numeric: true }),
      ),
    type: order.type,
    description: order.description,
    assigneeId: order.assigneeId,
    assignee: order.assignee,
    status: order.status,
    affectsRental: order.affectsRental,
    expectedCompletionAt: order.expectedCompletionAt,
    cost: order.cost,
    expenseId: order.expenseId,
    createdById: order.createdById,
    createdByName,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    completedAt: order.completedAt,
    acceptedById: order.acceptedById,
    acceptedAt: order.acceptedAt,
  };
}

export function getWorkOrderFeeName(type: WorkOrderType) {
  return feeNames[type];
}
