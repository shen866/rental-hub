import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { businessDateStart, startOfDay } from '../../common/utils/date.util';
import { resolvePagination } from '../../common/utils/paginate';
import { Room } from '../apartments/entities/room.entity';
import { BillingEngineService } from '../bills';
import { ManualExpensesService, ManualExpenseType } from '../expenses';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
} from '../leases/entities/lease.entity';
import {
  CompleteWorkOrderDto,
  CreateWorkOrderDto,
  ListWorkOrdersQueryDto,
  WorkOrderScope,
} from './dto/work-order.dto';
import {
  CostBearer,
  WorkOrder,
  WorkOrderStatus,
  WorkOrderType,
} from './entities/work-order.entity';
import { toWorkOrderDto, validateWorkOrderScope } from './work-order-details';

const OPEN_STATUSES = [
  WorkOrderStatus.REPORTED,
  WorkOrderStatus.ASSIGNED,
  WorkOrderStatus.PLANNED,
  WorkOrderStatus.IN_PROGRESS,
];

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly billing: BillingEngineService,
    private readonly manualExpenses: ManualExpensesService,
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
    return { items: orders.map(toWorkOrderDto), total };
  }

  /** 所有类型均用房间关联；装修必须带有效施工期，维修保洁只能选一个房间。 */
  async create(dto: CreateWorkOrderDto, operatorId: string) {
    validateWorkOrderScope(dto);
    const description = dto.description.trim();
    if (!description) throw new BadRequestException('请填写工单事项');
    return this.dataSource.transaction(async (manager) => {
      const rooms = await manager.getRepository(Room).find({
        where: {
          id: In(dto.roomIds),
          ...(dto.apartmentId && { apartmentId: dto.apartmentId }),
        },
      });
      if (rooms.length !== dto.roomIds.length)
        throw new BadRequestException('所选房间不存在或不属于当前公寓');
      const assignee = dto.assignee?.trim() || null;
      const order = await manager.getRepository(WorkOrder).save({
        type: dto.type,
        description,
        assignee,
        apartmentId: rooms[0].apartmentId,
        rooms,
        startDate: dto.startDate ?? null,
        endDate: dto.endDate ?? null,
        status:
          dto.type === WorkOrderType.RENOVATION
            ? WorkOrderStatus.PLANNED
            : assignee
              ? WorkOrderStatus.ASSIGNED
              : WorkOrderStatus.REPORTED,
        createdById: operatorId,
      });
      return this.getById(manager, order.id);
    });
  }

  /** 原子派单：旧快照不得覆盖已完工或已取消的工单。 */
  async assign(id: string, assignee: string) {
    if (!assignee.trim()) throw new BadRequestException('请填写执行人');
    const orders = this.dataSource.getRepository(WorkOrder);
    const result = await orders.update(
      {
        id,
        type: Not(WorkOrderType.RENOVATION),
        status: WorkOrderStatus.REPORTED,
      },
      { assignee: assignee.trim(), status: WorkOrderStatus.ASSIGNED },
    );
    if (!result.affected) {
      if (!(await orders.existsBy({ id })))
        throw new NotFoundException('工单不存在');
      throw new BadRequestException('仅待派单工单可以派单');
    }
    return this.getById(this.dataSource.manager, id);
  }

  /** 装修开工与签约共用房间行锁，且不改变现有租客的占用状态。 */
  async start(id: string) {
    return this.dataSource.transaction(async (manager) => {
      const order = await this.lockOrder(manager, id);
      if (
        order.type !== WorkOrderType.RENOVATION ||
        order.status !== WorkOrderStatus.PLANNED
      )
        throw new BadRequestException('仅待开工的装修工单可以开工');
      const { rooms } = await this.getById(manager, id);
      const activeRooms = await manager.getRepository(Room).find({
        where: {
          id: In(rooms.map((room) => room.id)),
          apartmentId: order.apartmentId,
        },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!rooms.length || activeRooms.length !== rooms.length)
        throw new BadRequestException('部分装修房间已删除或不属于当前公寓');
      await manager
        .getRepository(WorkOrder)
        .update(id, { status: WorkOrderStatus.IN_PROGRESS });
      return this.getById(manager, id);
    });
  }

  /** 未完工工单可取消；与完工并发时由状态条件保证只成功一次。 */
  async cancel(id: string) {
    const orders = this.dataSource.getRepository(WorkOrder);
    const result = await orders.update(
      { id, status: In(OPEN_STATUSES) },
      { status: WorkOrderStatus.CANCELLED },
    );
    if (!result.affected) {
      if (!(await orders.existsBy({ id })))
        throw new NotFoundException('工单不存在');
      throw new BadRequestException('仅未结束的工单可以取消');
    }
    return this.getById(this.dataSource.manager, id);
  }

  /** 完工与出账同事务；装修完工只解除出租限制。 */
  async complete(id: string, dto: CompleteWorkOrderDto) {
    return this.dataSource.transaction(async (manager) => {
      const order = await this.lockOrder(manager, id);
      const renovation = order.type === WorkOrderType.RENOVATION;
      const expected = renovation
        ? WorkOrderStatus.IN_PROGRESS
        : WorkOrderStatus.ASSIGNED;
      if (order.status !== expected)
        throw new BadRequestException(
          renovation ? '仅已开工的装修可以完工' : '仅已派单工单可以完工',
        );
      if (renovation && (dto.cost != null || dto.costBearer != null))
        throw new BadRequestException('装修工单完工无需登记费用');
      const charges = renovation
        ? {}
        : await this.settleCharges(manager, order, dto);
      await manager.getRepository(WorkOrder).update(id, {
        ...charges,
        status: WorkOrderStatus.COMPLETED,
        completedAt: new Date(),
      });
      return this.getById(manager, id);
    });
  }

  /** 先验证费用归属，再交由账务域创建应付或应收。 */
  private async settleCharges(
    manager: EntityManager,
    order: WorkOrder,
    dto: CompleteWorkOrderDto,
  ) {
    const cost = dto.cost;
    if (cost == null) throw new BadRequestException('请填写完工费用');
    const costBearer = dto.costBearer ?? null;
    if (cost > 0 && !costBearer)
      throw new BadRequestException('请选择费用承担方');
    const feeName = order.type === WorkOrderType.REPAIR ? '维修费' : '保洁费';
    const expenseId =
      cost > 0 && costBearer === CostBearer.LANDLORD
        ? await this.createExpense(manager, order, cost, feeName)
        : null;
    const billId =
      cost > 0 && costBearer === CostBearer.TENANT
        ? await this.createBill(manager, order, cost, feeName)
        : null;
    return { cost, costBearer, expenseId, billId };
  }

  /** 经营方承担的维修保洁费用记为应付。 */
  private async createExpense(
    manager: EntityManager,
    order: WorkOrder,
    cost: number,
    feeName: string,
  ) {
    const today = startOfDay(businessDateStart()).format('YYYY-MM-DD');
    const expense = await this.manualExpenses.createUnpaid(
      {
        apartmentId: order.apartmentId,
        payee: order.assignee ?? '维修保洁人员',
        expenseCategory: feeName,
        expenseType:
          order.type === WorkOrderType.REPAIR
            ? ManualExpenseType.MAINTENANCE
            : ManualExpenseType.HOUSEKEEPING,
        amount: cost,
        occurredDate: today,
        dueDate: today,
        note: `工单 ${order.id}：${order.description}`,
      },
      order.createdById,
      manager,
    );
    return expense.id;
  }

  /** 租客费用只计入关联房间的当前生效租约。 */
  private async createBill(
    manager: EntityManager,
    order: WorkOrder,
    cost: number,
    feeName: string,
  ) {
    const { rooms } = await this.getById(manager, order.id);
    const roomId = rooms[0]?.id;
    const lease =
      roomId &&
      (await manager.getRepository(Lease).findOne({
        where: { roomId, status: In(EFFECTIVE_LEASE_STATUSES) },
      }));
    if (!lease)
      throw new BadRequestException('租客承担费用时，房间必须存在生效租约');
    const bill = await this.billing.createWorkOrderBill(
      lease.id,
      order.id,
      cost,
      { name: feeName, description: order.description },
      manager,
    );
    return bill.id;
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
    return toWorkOrderDto(order);
  }
}
