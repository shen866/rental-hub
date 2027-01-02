import { requestRecordId } from '../../shared/database/request-record';
import { ConflictException } from '@nestjs/common';
import { RecordRepairDto } from './dto/work-order.dto';
import { WorkOrderType } from './entities/work-order.entity';
import { businessContext } from '../../shared/database/business-context';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { resolvePagination } from '../../common/utils/paginate';
import { PropertyQueryService } from '../apartments';
import { MemberQueryService } from '../identity';
import { User } from '../identity/entities/user.entity';
import { SystemSettingsService } from '../setup';
import {
  CompleteWorkOrderDto,
  CreateWorkOrderDto,
  ListWorkOrdersQueryDto,
  WorkOrderScope,
} from './dto/work-order.dto';
import { WorkOrder, WorkOrderStatus } from './entities/work-order.entity';
import { toWorkOrderDto } from './work-order-details';

const OPEN_STATUSES = [
  WorkOrderStatus.IN_PROGRESS,
  WorkOrderStatus.PENDING_ACCEPTANCE,
];

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: SystemSettingsService,
    private readonly members: MemberQueryService,
    private readonly properties: PropertyQueryService,
  ) {}

  /** 房间过滤只筛工单，结果仍带回该工单的全部关联房间。 */
  async list(filters: ListWorkOrdersQueryDto) {
    const { skip, take } = resolvePagination(filters.page, filters.pageSize);
    const manager = this.dataSource.manager;
    const orders = manager.getRepository(WorkOrder);
    const query = orders
      .createQueryBuilder('workOrder')
      .withDeleted()
      .innerJoinAndSelect('workOrder.apartment', 'apartment')
      .orderBy('workOrder.createdAt', 'DESC')
      .addOrderBy('workOrder.id', 'DESC')
      .offset(skip)
      .limit(take);
    if (filters.scope === WorkOrderScope.OPEN)
      query
        .orderBy('workOrder.expectedCompletionAt', 'ASC')
        .addOrderBy('workOrder.id', 'ASC');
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
    if (filters.assigneeId)
      query.andWhere('workOrder.assigneeId = :assigneeId', {
        assigneeId: filters.assigneeId,
      });
    if (filters.roomId)
      query.andWhere(
        `EXISTS (SELECT 1 FROM work_order_rooms link
          WHERE link."workOrderId" = workOrder.id AND link."roomId" = :roomId)`,
        { roomId: filters.roomId },
      );
    const [page, total] = await query.getManyAndCount();
    if (!page.length) return { items: [], total };
    // 房间筛选只决定工单是否入选。分页完成后再批量读取全部位置，按主记录顺序映射。
    const [locations, creatorNames] = await Promise.all([
      orders.find({
        select: { id: true, rooms: { id: true, roomNo: true } },
        where: { id: In(page.map((order) => order.id)) },
        withDeleted: true,
        relations: { rooms: true },
      }),
      this.members.names(
        manager,
        page.map((order) => order.createdById),
      ),
    ]);
    const roomsByOrder = new Map(
      locations.map((order) => [order.id, order.rooms]),
    );
    return {
      items: page.map((order) =>
        toWorkOrderDto(
          order,
          creatorNames.get(order.createdById),
          roomsByOrder.get(order.id) ?? [],
        ),
      ),
      total,
    };
  }

  /** 登记后直接进入执行中，未指定时由创建者负责。 */
  async create(dto: CreateWorkOrderDto, operator: User) {
    const description = dto.description.trim();
    if (!description) throw new BadRequestException('请填写工单事项');
    return this.dataSource.transaction(async (manager) => {
      const rooms = await this.properties.roomsInApartment(
        manager,
        dto.apartmentId,
        dto.roomIds,
      );
      if (rooms.length !== dto.roomIds.length)
        throw new BadRequestException('所选房间不存在或不属于当前公寓');
      const assignee = dto.assigneeId
        ? await this.assignmentName(manager, dto.apartmentId, dto.assigneeId)
        : operator.username;
      const order = await manager.getRepository(WorkOrder).save({
        type: dto.type,
        description,
        assigneeId: dto.assigneeId ?? operator.id,
        assignee,
        assignments: dto.assigneeId
          ? [{ at: new Date().toISOString(), name: assignee }]
          : [],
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

  /** 补记当日维修，在同一事务中交给正常验收入口。重复请求一律拒绝，避免二次付款。 */
  async pendingRepair(
    manager: EntityManager,
    dto: RecordRepairDto,
    operator: User,
  ) {
    const description = dto.description.trim();
    if (
      !description ||
      dto.apartmentId !== businessContext.getStore()?.apartmentId
    )
      throw new BadRequestException('请核对公寓和维修事项');
    const id = await requestRecordId(
      manager,
      'maintenance_work_orders',
      dto.requestId,
    );
    const orders = manager.getRepository(WorkOrder);
    if (await orders.exists({ where: { id }, withDeleted: true }))
      throw new ConflictException('本次维修已登记，请核对已完成工单和付款记录');
    const rooms = await this.properties.roomsInApartment(
      manager,
      dto.apartmentId,
      dto.roomIds,
    );
    if (rooms.length !== dto.roomIds.length)
      throw new BadRequestException('所选房间不存在或不属于当前公寓');
    await orders.save({
      id,
      description,
      rooms,
      type: WorkOrderType.REPAIR,
      apartmentId: dto.apartmentId,
      expectedCompletionAt: new Date(),
      assigneeId: operator.id,
      assignee: operator.username,
      createdById: operator.id,
      affectsRental: false,
      cost: dto.cost,
      status: WorkOrderStatus.PENDING_ACCEPTANCE,
    });
    return id;
  }

  private async assignmentName(
    manager: EntityManager,
    apartmentId: string,
    userId: string,
  ) {
    const name = await this.members.activeNameForAssignment(
      manager,
      apartmentId,
      userId,
    );
    if (name == null) throw new BadRequestException('负责人不在本公寓或已停用');
    return name;
  }

  /** 未完成工单可以流转给任意在职团队成员，原子条件避免覆盖已完成状态。 */
  async transfer(id: string, assigneeId: string) {
    return this.dataSource.transaction(async (manager) => {
      const current = businessContext.getStore();
      if (!current) throw new BadRequestException('请先进入公寓');
      const assignee = await this.assignmentName(
        manager,
        current.apartmentId,
        assigneeId,
      );
      const orders = manager.getRepository(WorkOrder);
      const order = await this.lockOrder(manager, id);
      if (!OPEN_STATUSES.includes(order.status))
        throw new BadRequestException('仅未完成工单可以流转负责人');
      await orders.update(
        { id, status: order.status },
        {
          assigneeId,
          assignee,
          assignments: [
            ...order.assignments,
            { at: new Date().toISOString(), name: assignee },
          ],
        },
      );
      return this.getById(manager, id);
    });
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
        status: completed
          ? WorkOrderStatus.COMPLETED
          : WorkOrderStatus.PENDING_ACCEPTANCE,
        ...(completed && { completedAt: new Date() }),
      });
      return this.getById(manager, id);
    });
  }

  async lockForAcceptance(manager: EntityManager, id: string) {
    const order = await this.lockOrder(manager, id);
    if (order.status !== WorkOrderStatus.PENDING_ACCEPTANCE)
      throw new BadRequestException('仅待验收工单可以验收');
    return order;
  }

  /** 调用方已锁定待验收工单，记录验收人及完成时间。 */
  async finishAcceptance(
    manager: EntityManager,
    id: string,
    operatorId: string,
  ) {
    const now = new Date();
    await manager.getRepository(WorkOrder).update(id, {
      status: WorkOrderStatus.COMPLETED,
      acceptedById: operatorId,
      acceptedAt: now,
      completedAt: now,
    });
    return this.getById(manager, id);
  }

  private async lockOrder(manager: EntityManager, id: string) {
    const order = await manager.getRepository(WorkOrder).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!order) throw new NotFoundException('工单不存在');
    return order;
  }

  private async getById(manager: EntityManager, id: string) {
    const order = await manager.getRepository(WorkOrder).findOneOrFail({
      where: { id },
      withDeleted: true,
      relations: { apartment: true, rooms: true },
    });
    const names = await this.members.names(manager, [order.createdById]);
    return toWorkOrderDto(order, names.get(order.createdById));
  }
}
