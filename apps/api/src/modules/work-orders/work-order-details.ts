import { BadRequestException } from '@nestjs/common';
import { CreateWorkOrderDto, WorkOrderDto } from './dto/work-order.dto';
import { WorkOrder, WorkOrderType } from './entities/work-order.entity';

/** 校验三类工单的房间范围与施工日期要求。 */
export function validateWorkOrderScope(dto: CreateWorkOrderDto) {
  if (dto.type === WorkOrderType.RENOVATION) {
    if (
      !dto.apartmentId ||
      !dto.roomIds.length ||
      !dto.startDate ||
      !dto.endDate
    )
      throw new BadRequestException('装修需填写公寓、房间和施工日期');
    if (dto.endDate < dto.startDate)
      throw new BadRequestException('装修结束日不能早于开始日');
    return;
  }
  if (dto.roomIds.length !== 1)
    throw new BadRequestException('维修和保洁工单只能关联一个房间');
  if (dto.startDate != null || dto.endDate != null)
    throw new BadRequestException('只有装修工单可以填写施工日期');
}

/** 列表和操作响应只返回显示工单所需的公寓及房间信息。 */
export function toWorkOrderDto(order: WorkOrder): WorkOrderDto {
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
    assignee: order.assignee,
    status: order.status,
    cost: order.cost,
    costBearer: order.costBearer,
    billId: order.billId,
    expenseId: order.expenseId,
    startDate: order.startDate,
    endDate: order.endDate,
    createdById: order.createdById,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    completedAt: order.completedAt,
  };
}
