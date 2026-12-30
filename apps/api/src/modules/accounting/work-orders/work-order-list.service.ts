import { Injectable } from '@nestjs/common';
import { ManualExpensesService } from '../../expenses';
import {
  WorkOrdersService,
  type ListWorkOrdersQueryDto,
} from '../../work-orders';

/** 账务层仅补齐当前页的来源应付，工单域不依赖支出域。 */
@Injectable()
export class WorkOrderListService {
  constructor(
    private readonly workOrders: WorkOrdersService,
    private readonly expenses: ManualExpensesService,
  ) {}
  async list(query: ListWorkOrdersQueryDto) {
    const page = await this.workOrders.list(query);
    const sources = await this.expenses.workOrderExpenses(
      page.items.map((order) => order.id),
    );
    return {
      ...page,
      items: page.items.map((order) => ({
        ...order,
        expenseId: sources.get(order.id) ?? null,
      })),
    };
  }
}
