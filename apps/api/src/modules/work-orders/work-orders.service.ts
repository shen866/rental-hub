import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { businessDateStart, startOfDay } from '../../common/utils/date.util';
import { Room } from '../apartments/entities/room.entity';
import { BillingEngineService } from '../bills';
import { ManualExpensesService, ManualExpenseType } from '../expenses';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
} from '../leases/entities/lease.entity';
import { CompleteWorkOrderDto, CreateWorkOrderDto } from './dto/work-order.dto';
import {
  CostBearer,
  WorkOrder,
  WorkOrderStatus,
  WorkOrderType,
} from './entities/work-order.entity';

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly billing: BillingEngineService,
    private readonly manualExpenses: ManualExpensesService,
  ) {}

  list(status?: WorkOrderStatus, roomId?: string) {
    return this.dataSource.getRepository(WorkOrder).find({
      where: {
        ...(status ? { status } : {}),
        ...(roomId ? { roomId } : {}),
      },
      relations: { room: { apartment: true } },
      order: { createdAt: 'DESC' },
    });
  }

  async create(dto: CreateWorkOrderDto, operatorId: string) {
    const room = await this.dataSource.getRepository(Room).findOne({
      where: { id: dto.roomId },
    });
    if (!room) throw new NotFoundException('房间不存在');
    return this.dataSource.getRepository(WorkOrder).save({
      roomId: dto.roomId,
      type: dto.type,
      description: dto.description.trim(),
      assignee: dto.assignee?.trim() || null,
      status: dto.assignee
        ? WorkOrderStatus.ASSIGNED
        : WorkOrderStatus.REPORTED,
      createdById: operatorId,
    });
  }

  /** 原子派单：旧快照不得覆盖已完工或已取消的工单。 */
  async assign(id: string, assignee: string) {
    const orders = this.dataSource.getRepository(WorkOrder);
    const result = await orders.update(
      { id, status: WorkOrderStatus.REPORTED },
      {
        assignee: assignee.trim(),
        status: WorkOrderStatus.ASSIGNED,
      },
    );
    if (!result.affected) {
      if (!(await orders.existsBy({ id })))
        throw new NotFoundException('工单不存在');
      throw new BadRequestException('仅待派单工单可以派单');
    }
    return orders.findOneBy({ id });
  }

  /** 未完工工单可取消；与完工并发时由状态条件保证只有一个迁移成功。 */
  async cancel(id: string) {
    const orders = this.dataSource.getRepository(WorkOrder);
    const result = await orders.update(
      {
        id,
        status: In([WorkOrderStatus.REPORTED, WorkOrderStatus.ASSIGNED]),
      },
      { status: WorkOrderStatus.CANCELLED },
    );
    if (!result.affected) {
      if (!(await orders.existsBy({ id })))
        throw new NotFoundException('工单不存在');
      throw new BadRequestException('仅待派单或待完工工单可以取消');
    }
    return orders.findOneBy({ id });
  }

  /** 完工与费用归属同事务落库，失败时不会留下已完工但未出账的工单。 */
  async complete(id: string, dto: CompleteWorkOrderDto) {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager.getRepository(WorkOrder).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw new NotFoundException('工单不存在');
      if (order.status !== WorkOrderStatus.ASSIGNED)
        throw new BadRequestException('仅已派单工单可以完工');
      const room = await manager.getRepository(Room).findOneOrFail({
        where: { id: order.roomId },
      });
      const feeName = order.type === WorkOrderType.REPAIR ? '维修费' : '保洁费';
      let expenseId: string | null = null;
      let billId: string | null = null;
      if (dto.cost > 0 && dto.costBearer === CostBearer.LANDLORD) {
        const today = startOfDay(businessDateStart()).format('YYYY-MM-DD');
        const expense = await this.manualExpenses.createUnpaid(
          {
            apartmentId: room.apartmentId,
            payee: order.assignee ?? '维修保洁人员',
            expenseCategory: feeName,
            expenseType:
              order.type === WorkOrderType.REPAIR
                ? ManualExpenseType.MAINTENANCE
                : ManualExpenseType.HOUSEKEEPING,
            amount: dto.cost,
            occurredDate: today,
            dueDate: today,
            note: `工单 ${order.id}：${order.description}`,
          },
          order.createdById,
          manager,
        );
        expenseId = expense.id;
      }
      if (dto.cost > 0 && dto.costBearer === CostBearer.TENANT) {
        const lease = await manager.getRepository(Lease).findOne({
          where: { roomId: room.id, status: In(EFFECTIVE_LEASE_STATUSES) },
        });
        if (!lease)
          throw new BadRequestException('租客承担费用时，房间必须存在生效租约');
        const bill = await this.billing.createWorkOrderBill(
          lease.id,
          order.id,
          dto.cost,
          { name: feeName, description: order.description },
          manager,
        );
        billId = bill.id;
      }
      await manager.getRepository(WorkOrder).update(id, {
        status: WorkOrderStatus.COMPLETED,
        cost: dto.cost,
        costBearer: dto.costBearer,
        expenseId,
        billId,
        completedAt: new Date(),
      });
      return manager.getRepository(WorkOrder).findOne({
        where: { id },
        relations: { room: { apartment: true } },
      });
    });
  }
}
