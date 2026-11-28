import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { businessDateStart, startOfDay } from '../../common/utils/date.util';
import { resolvePagination } from '../../common/utils/paginate';
import { Room } from '../apartments/entities/room.entity';
import { ManualExpensesService, ManualExpenseType } from '../expenses';
import { User } from '../identity/entities/user.entity';
import { SystemSettingsService } from '../setup';
import {
  CompleteWorkOrderDto,
  CreateWorkOrderDto,
  ListWorkOrdersQueryDto,
  WorkOrderScope,
} from './dto/work-order.dto';
import {
  WorkOrder,
  WorkOrderStatus,
  WorkOrderType,
} from './entities/work-order.entity';
import { getWorkOrderFeeName, toWorkOrderDto } from './work-order-details';

const OPEN_STATUSES = [
  WorkOrderStatus.IN_PROGRESS,
  WorkOrderStatus.PENDING_ACCEPTANCE,
];

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly manualExpenses: ManualExpensesService,
    private readonly settings: SystemSettingsService,
  ) {}

  /** 房间过滤只筛工单，结果仍带回该工单的全部关联房间。 */
  async list(filters: ListWorkOrdersQueryDto) {
    const { skip, take } = resolvePagination(filters.page, filters.pageSize);
    const query = this.withLocations(this.dataSource.manager)
      .orderBy('workOrder.createdAt', 'DESC')
      .addOrderBy('workOrder.id', 'DESC')
      .skip(skip)
      .take(take);
    if (filters.status)
      query.andWhere('workOrder.status = :status', { status: filters.status });
    if (filters.scope)
      query.andWhere(
        filters.scope === WorkOrderScope.OPEN
          ? 'workOrder.status IN (:...statuses)'
          : 'workOrder.status NOT IN (:...statuses)',
        { statuses: OPEN_STATUSES },
      );
    if (filters.type)
      query.andWhere('workOrder.type = :type', { type: filters.type });
    if (filters.apartmentId)
      query.andWhere('workOrder.apartmentId = :apartmentId', {
        apartmentId: filters.apartmentId,
      });
    if (filters.roomId)
      query.andWhere(
        `EXISTS (SELECT 1 FROM work_order_rooms link
          WHERE link."workOrderId" = workOrder.id AND link."roomId" = :roomId)`,
        { roomId: filters.roomId },
      );
    const [orders, total] = await query.getManyAndCount();
    const creators = await this.dataSource.getRepository(User).findBy({
      id: In([...new Set(orders.map((order) => order.createdById))]),
    });
    const creatorNames = new Map(
      creators.map((creator) => [creator.id, creator.username]),
    );
    return {
      items: orders.map((order) =>
        toWorkOrderDto(order, creatorNames.get(order.createdById)),
      ),
      total,
    };
  }

  /** 登记后直接进入执行中，创建者为初始执行负责人。 */
  async create(dto: CreateWorkOrderDto, operator: User) {
    const description = dto.description.trim();
    if (!description) throw new BadRequestException('请填写工单事项');
    return this.dataSource.transaction(async (manager) => {
      const rooms = await manager.getRepository(Room).find({
        where: { id: In(dto.roomIds), apartmentId: dto.apartmentId },
      });
      if (rooms.length !== dto.roomIds.length)
        throw new BadRequestException('所选房间不存在或不属于当前公寓');
      const order = await manager.getRepository(WorkOrder).save({
        type: dto.type,
        description,
        assigneeId: operator.id,
        assignee: operator.username,
        apartmentId: dto.apartmentId,
        rooms,
        affectsRental: dto.affectsRental,
        expectedCompletionAt: new Date(dto.expectedCompletionAt),
        status: WorkOrderStatus.IN_PROGRESS,
        createdById: operator.id,
      });
      return this.getById(manager, order.id);
    });
  }

  /** 未完成工单可以流转给任意在职团队成员，原子条件避免覆盖已完成状态。 */
  async transfer(id: string, assigneeId: string) {
    const assignee = await this.dataSource.getRepository(User).findOneBy({
      id: assigneeId,
      disabledAt: IsNull(),
    });
    if (!assignee) throw new BadRequestException('负责人不存在或已停用');
    const orders = this.dataSource.getRepository(WorkOrder);
    const result = await orders.update(
      { id, status: In(OPEN_STATUSES) },
      { assigneeId, assignee: assignee.username },
    );
    if (!result.affected) {
      if (!(await orders.existsBy({ id })))
        throw new NotFoundException('工单不存在');
      throw new BadRequestException('仅未完成工单可以流转负责人');
    }
    return this.getById(this.dataSource.manager, id);
  }

  /** 完工时填报实际费用。有费用时始终交管理员验收确认支出。 */
  async complete(id: string, dto: CompleteWorkOrderDto) {
    const settings = await this.settings.getSystemSettings();
    return this.dataSource.transaction(async (manager) => {
      const order = await this.lockOrder(manager, id);
      if (order.status !== WorkOrderStatus.IN_PROGRESS)
        throw new BadRequestException('仅执行中的工单可以标记完成');
      const cost = dto.cost;
      const completed = settings.skipWorkOrderAcceptance && cost === 0;
      await manager.getRepository(WorkOrder).update(id, {
        cost,
        expenseId: null,
        status: completed
          ? WorkOrderStatus.COMPLETED
          : WorkOrderStatus.PENDING_ACCEPTANCE,
        ...(completed && { completedAt: new Date() }),
      });
      return this.getById(manager, id);
    });
  }

  /** 验收负责人在待验收阶段确认通过，工单才进入最终完成状态。 */
  async accept(id: string, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      const order = await this.lockOrder(manager, id);
      if (order.status !== WorkOrderStatus.PENDING_ACCEPTANCE)
        throw new BadRequestException('仅待验收工单可以验收');
      const expenseId =
        order.expenseId ??
        (order.cost != null && order.cost > 0
          ? await this.createExpense(manager, order, order.cost, operatorId)
          : null);
      const now = new Date();
      await manager.getRepository(WorkOrder).update(id, {
        status: WorkOrderStatus.COMPLETED,
        expenseId,
        acceptedById: operatorId,
        acceptedAt: now,
        completedAt: now,
      });
      return this.getById(manager, id);
    });
  }

  /** 工单支出由当前执行负责人收款，并与工单完成动作保持同一事务。 */
  private async createExpense(
    manager: EntityManager,
    order: WorkOrder,
    cost: number,
    operatorId: string,
  ) {
    const today = startOfDay(businessDateStart()).format('YYYY-MM-DD');
    const expenseType =
      order.type === WorkOrderType.REPAIR
        ? ManualExpenseType.MAINTENANCE
        : order.type === WorkOrderType.CLEANING
          ? ManualExpenseType.HOUSEKEEPING
          : ManualExpenseType.RENOVATION;
    const expense = await this.manualExpenses.createUnpaid(
      {
        apartmentId: order.apartmentId,
        payee: order.assignee ?? undefined,
        expenseCategory: getWorkOrderFeeName(order.type),
        expenseType,
        amount: cost,
        occurredDate: today,
        dueDate: today,
        note: `工单 ${order.id}：${order.description}`,
      },
      operatorId,
      manager,
    );
    return expense.id;
  }

  private async lockOrder(manager: EntityManager, id: string) {
    const order = await manager.getRepository(WorkOrder).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!order) throw new NotFoundException('工单不存在');
    return order;
  }

  private withLocations(manager: EntityManager) {
    return manager
      .getRepository(WorkOrder)
      .createQueryBuilder('workOrder')
      .withDeleted()
      .innerJoinAndSelect('workOrder.apartment', 'apartment')
      .leftJoinAndSelect('workOrder.rooms', 'room');
  }

  private async getById(manager: EntityManager, id: string) {
    const order = await manager.getRepository(WorkOrder).findOneOrFail({
      where: { id },
      withDeleted: true,
      relations: { apartment: true, rooms: true },
    });
    const creator = await manager
      .getRepository(User)
      .findOneBy({ id: order.createdById });
    return toWorkOrderDto(order, creator?.username);
  }
}
