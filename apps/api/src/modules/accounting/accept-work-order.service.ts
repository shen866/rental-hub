import { User } from '../identity/entities/user.entity';
import { PERMISSIONS, hasPermission } from '../identity/permissions.constants';
import { RecordRepairDto } from '../work-orders';
import {
  Injectable,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { businessDateStart, startOfDay } from '../../common/utils/date.util';
import { ManualExpensesService, ManualExpenseType } from '../expenses';
import { WorkOrdersService } from '../work-orders';
import {
  WorkOrder,
  WorkOrderType,
} from '../work-orders/entities/work-order.entity';

const feeNames: Record<WorkOrderType, string> = {
  [WorkOrderType.REPAIR]: '维修费',
  [WorkOrderType.CLEANING]: '保洁费',
  [WorkOrderType.RENOVATION]: '装修费',
};

@Injectable()
export class AcceptWorkOrderService {
  constructor(
    private readonly db: DataSource,
    private readonly orders: WorkOrdersService,
    private readonly manualExpenses: ManualExpensesService,
  ) {}

  /** 工单、验收、应付及可选付款共同提交。 */
  recordRepair(dto: RecordRepairDto, operator: User) {
    if (
      dto.method &&
      !hasPermission(
        operator.role?.permissions ?? [],
        PERMISSIONS.DISBURSEMENT_PAY,
      )
    )
      throw new ForbiddenException('登记已付款维修需要付款权限');
    if (dto.method && !dto.cost)
      throw new BadRequestException('零费用不能登记付款');
    return this.db.transaction(async (manager) => {
      const id = await this.orders.pendingRepair(manager, dto, operator);
      return this.acceptLocked(manager, id, operator.id, dto.method);
    });
  }

  /** 锁内复核验收，工单和对应应付一起提交。 */
  accept(id: string, operatorId: string) {
    return this.db.transaction((manager) =>
      this.acceptLocked(manager, id, operatorId),
    );
  }

  private async acceptLocked(
    manager: EntityManager,
    id: string,
    operatorId: string,
    method?: RecordRepairDto['method'],
  ) {
    const order = await this.orders.lockForAcceptance(manager, id);
    const expenseId =
      order.cost != null && order.cost > 0
        ? await this.createExpense(
            manager,
            order,
            order.cost,
            operatorId,
            method,
          )
        : null;
    const completed = await this.orders.finishAcceptance(
      manager,
      id,
      operatorId,
    );
    return { ...completed, expenseId };
  }

  /** 工单支出由当前执行负责人收款，并与工单完成动作保持同一事务。 */
  private async createExpense(
    manager: EntityManager,
    order: WorkOrder,
    cost: number,
    operatorId: string,
    method?: RecordRepairDto['method'],
  ) {
    const today = startOfDay(businessDateStart()).format('YYYY-MM-DD');
    const expenseType =
      order.type === WorkOrderType.REPAIR
        ? ManualExpenseType.MAINTENANCE
        : order.type === WorkOrderType.CLEANING
          ? ManualExpenseType.HOUSEKEEPING
          : ManualExpenseType.RENOVATION;
    return this.manualExpenses.recordWorkOrderExpense(
      manager,
      order.id,
      {
        apartmentId: order.apartmentId,
        payee: order.assignee ?? undefined,
        expenseCategory: feeNames[order.type],
        expenseType,
        amount: cost,
        ...(method && { paid: true, method }),
        occurredDate: today,
        dueDate: today,
        note: `工单 ${order.id}：${order.description}`,
      },
      operatorId,
    );
  }
}
