import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import {
  addMoney,
  depositAvailable,
  subMoney,
} from '../../../common/utils/money.util';
import { ApartmentsService } from '../../apartments/apartments.service';
import {
  Apartment,
  ApartmentOperationStatus,
  ApartmentStatus,
} from '../../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import {
  Checkout,
  CheckoutStatus,
} from '../../checkouts/entities/checkout.entity';
import {
  Settlement,
  SettlementStatus,
} from '../../checkouts/entities/settlement.entity';
import { ExpenseCategory } from '../../expenses/entities/expense-item.entity';
import { Expense, ExpenseStatus } from '../../expenses/entities/expense.entity';
import { ExpenseEngineService } from '../../expenses/services/expense-engine.service';
import { ExpensePaymentsService } from '../../expenses/services/expense-payments.service';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { TerminateMasterLeaseDto } from '../dto/terminate-master-lease.dto';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
  MasterLeaseStatus,
} from '../entities/master-lease.entity';
import { LandlordDepositService } from './landlord-deposit.service';
import { MasterLeasesService } from './master-leases.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { SettleLandlordDepositService } from './settle-landlord-deposit.service';

/** 退房结果 */
export type TerminateMasterLeaseResult = {
  masterLease: MasterLease;
  checkout: Checkout;
  settlement: Settlement;
};

/**
 * 退房编排（masterLease.terminate，§5.4）：
 * 前置校验（合同生效 + 公寓无生效租约，否则 409 返回待清租约列表）→
 * Checkout（PENDING→INSPECTED）→ 结清未结应付（差额转 Settlement.outstandingAmount）→
 * 押金清算（DEDUCT/RECOVER 流水）→ Checkout/Settlement 置 SETTLED、合同 TERMINATED、
 * 清空 currentMasterLeaseId；房态仅防御性清 OCCUPIED。
 */
@Injectable()
export class TerminateMasterLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeasesService: MasterLeasesService,
    private readonly apartmentsService: ApartmentsService,
    private readonly leaseQueries: LeaseQueryService,
    private readonly expenseEngine: ExpenseEngineService,
    private readonly expensePayments: ExpensePaymentsService,
    private readonly landlordDepositService: LandlordDepositService,
    private readonly settleDeposit: SettleLandlordDepositService,
    private readonly outbox: OutboxPublisher,
  ) {}

  async execute(
    id: string,
    dto: TerminateMasterLeaseDto,
    operatorId: string,
  ): Promise<TerminateMasterLeaseResult> {
    const masterLease = await this.masterLeasesService.getById(id);
    if (!EFFECTIVE_MASTER_LEASE_STATUSES.includes(masterLease.status)) {
      throw new BadRequestException('仅生效中的拿房合同可以退房');
    }
    await this.assertNoBlockingLeases(masterLease);
    if (dto.paymentAmount && !dto.paymentMethod) {
      throw new BadRequestException('结清应付时必须指定付款方式');
    }

    const { checkoutId, settlementId } = await this.dataSource.transaction(
      async (manager) => {
        const checkout = await this.createInspectedCheckout(id, dto, manager);
        const outstanding = await this.settleOpenExpenses(
          masterLease,
          dto,
          operatorId,
          manager,
        );
        const depositSettlement = await this.settleDepositByInspection(
          id,
          dto,
          operatorId,
          manager,
        );
        const settlement = await this.createSettlementSnapshot(
          checkout.id,
          id,
          dto,
          outstanding,
          depositSettlement,
          manager,
        );
        await this.finalizeTermination(masterLease, checkout.id, manager);
        await this.recordTerminateEvents(id, checkout.id, manager);

        return { checkoutId: checkout.id, settlementId: settlement.id };
      },
    );

    const [result, checkout, settlement] = await Promise.all([
      this.masterLeasesService.getById(id),
      this.dataSource.getRepository(Checkout).findOne({
        where: { id: checkoutId },
      }),
      this.dataSource.getRepository(Settlement).findOne({
        where: { id: settlementId },
      }),
    ]);
    return {
      masterLease: result,
      checkout: checkout as Checkout,
      settlement: settlement as Settlement,
    };
  }

  /** 前置：公寓下不得存在生效租约，否则 blocked（人工选择等待或转 forceTerminate） */
  private async assertNoBlockingLeases(
    masterLease: MasterLease,
  ): Promise<void> {
    const blockingLeases = await this.leaseQueries.findEffectiveByApartment(
      masterLease.apartmentId,
    );
    if (blockingLeases.length === 0) return;
    throw new ConflictException({
      message: '公寓内存在生效中的租约，无法退房',
      blockedLeases: blockingLeases.map((lease) => ({
        leaseId: lease.id,
        roomId: lease.roomId,
        roomNo: lease.room?.roomNo,
        status: lease.status,
        endDate: lease.endDate,
      })),
    });
  }

  /** 步骤 1：创建验收单 PENDING → 录入验收与损坏扣款 → INSPECTED */
  private async createInspectedCheckout(
    masterLeaseId: string,
    dto: TerminateMasterLeaseDto,
    manager: EntityManager,
  ): Promise<Checkout> {
    const checkout = await manager.getRepository(Checkout).save(
      manager.getRepository(Checkout).create({
        masterLeaseId,
        status: CheckoutStatus.PENDING,
      }),
    );
    await manager.getRepository(Checkout).update(checkout.id, {
      status: CheckoutStatus.INSPECTED,
      inspectionNote: dto.inspectionNote ?? null,
      damageDeduction: dto.damageDeduction ?? 0,
    });
    return { ...checkout, status: CheckoutStatus.INSPECTED };
  }

  /** 步骤 2：补齐到期应付（幂等）后按付款参数结清，返回未结差额与其中水电部分 */
  private async settleOpenExpenses(
    masterLease: MasterLease,
    dto: TerminateMasterLeaseDto,
    operatorId: string,
    manager: EntityManager,
  ): Promise<{ outstanding: number; utilityOutstanding: number }> {
    await this.expenseEngine.generateMasterLeaseExpenses(
      masterLease,
      {},
      manager,
    );
    if (dto.paymentAmount) {
      await this.expensePayments.recordMasterLeasePayment(
        masterLease.id,
        operatorId,
        { amount: dto.paymentAmount, method: dto.paymentMethod! },
        manager,
      );
    }
    return this.sumOutstandingAmounts(masterLease.id, manager);
  }

  /** 押金清算入参（按验收结果被扣 + 回收） */
  private async settleDepositByInspection(
    masterLeaseId: string,
    dto: TerminateMasterLeaseDto,
    operatorId: string,
    manager: EntityManager,
  ): Promise<{ applied: number; returned: number }> {
    const deposit = await this.landlordDepositService.findByMasterLease(
      masterLeaseId,
      manager,
    );
    if (!deposit) return { applied: 0, returned: 0 };
    const available = depositAvailable(deposit);
    const applied = Math.min(dto.damageDeduction ?? 0, available);
    const returned = subMoney(available, applied);
    await this.settleDeposit.execute(
      masterLeaseId,
      {
        deductAmount: applied,
        recoverAmount: returned,
        recoverMethod: dto.recoverMethod,
        note: '退房清算',
        operatorId,
      },
      manager,
    );
    return { applied, returned };
  }

  /** 步骤 4：创建清算单（只读快照）并置 SETTLED */
  private async createSettlementSnapshot(
    checkoutId: string,
    masterLeaseId: string,
    dto: TerminateMasterLeaseDto,
    outstanding: { outstanding: number; utilityOutstanding: number },
    depositSettlement: { applied: number; returned: number },
    manager: EntityManager,
  ): Promise<Settlement> {
    return manager.getRepository(Settlement).save(
      manager.getRepository(Settlement).create({
        checkoutId,
        masterLeaseId,
        unpaidAmount: outstanding.outstanding,
        utilityAmount: outstanding.utilityOutstanding,
        damageAmount: dto.damageDeduction ?? 0,
        depositAppliedAmount: depositSettlement.applied,
        depositReturnedAmount: depositSettlement.returned,
        outstandingAmount: outstanding.outstanding,
        status: SettlementStatus.SETTLED,
      }),
    );
  }

  /** 步骤 5/6：验收单 SETTLED、合同 TERMINATED、清空合同指针、公寓置终态、防御性释放房间 */
  private async finalizeTermination(
    masterLease: MasterLease,
    checkoutId: string,
    manager: EntityManager,
  ): Promise<void> {
    await manager.getRepository(Checkout).update(checkoutId, {
      status: CheckoutStatus.SETTLED,
    });
    await manager.getRepository(MasterLease).update(masterLease.id, {
      status: MasterLeaseStatus.TERMINATED,
      terminatedAt: new Date(),
    });
    await this.apartmentsService.setCurrentMasterLease(
      masterLease.apartmentId,
      null,
      manager,
    );
    await manager.getRepository(Apartment).update(masterLease.apartmentId, {
      status: ApartmentStatus.TERMINATED,
      operationStatus: ApartmentOperationStatus.NORMAL,
    });
    // 房态仅防御性清 OCCUPIED（MAINTENANCE/SELF_USE 不动）
    await manager.getRepository(Room).update(
      {
        apartmentId: masterLease.apartmentId,
        status: RoomStatus.OCCUPIED,
      },
      { status: RoomStatus.VACANT },
    );
  }

  /** 域事件：拿房合同终止 + 退房结算完成（同事务，ADR-002） */
  private async recordTerminateEvents(
    masterLeaseId: string,
    checkoutId: string,
    manager: EntityManager,
  ): Promise<void> {
    await this.outbox.record(
      {
        eventType: DomainEventType.MasterLeaseTerminated,
        aggregateType: AggregateType.MasterLease,
        aggregateId: masterLeaseId,
        payload: { masterLeaseId },
      },
      manager,
    );
    await this.outbox.record(
      {
        eventType: DomainEventType.CheckoutSettled,
        aggregateType: AggregateType.Checkout,
        aggregateId: checkoutId,
        payload: { checkoutId, masterLeaseId },
      },
      manager,
    );
  }

  /**
   * 未结应付差额与其中总表水电部分（清算快照口径）。
   * 一次取回含条目的应付列表合并计算，避免同条件查库两次。
   */
  private async sumOutstandingAmounts(
    masterLeaseId: string,
    manager: EntityManager,
  ): Promise<{ outstanding: number; utilityOutstanding: number }> {
    const expenses = await manager.getRepository(Expense).find({
      where: {
        masterLeaseId,
        status: Not(In([ExpenseStatus.VOID, ExpenseStatus.PAID])),
      },
      relations: { items: true },
    });
    let outstanding = 0;
    let utilityOutstanding = 0;
    for (const expense of expenses) {
      outstanding = addMoney(
        outstanding,
        Math.max(0, subMoney(expense.totalAmount, expense.paidAmount)),
      );
      utilityOutstanding = addMoney(
        utilityOutstanding,
        ...expense.items
          .filter((item) => item.category === ExpenseCategory.UTILITY)
          .map((item) => item.amount),
      );
    }
    return { outstanding, utilityOutstanding };
  }

  /** 未结应付差额合计（结不清的部分由二房东补付） */
  private async sumOutstanding(
    masterLeaseId: string,
    manager: EntityManager,
  ): Promise<number> {
    const expenses = await manager.getRepository(Expense).find({
      where: {
        masterLeaseId,
        status: Not(In([ExpenseStatus.VOID, ExpenseStatus.PAID])),
      },
    });
    return expenses.reduce(
      (sum, expense) =>
        addMoney(
          sum,
          Math.max(0, subMoney(expense.totalAmount, expense.paidAmount)),
        ),
      0,
    );
  }

  /** 未结应付中总表水电部分（清算快照口径） */
  private async sumUtilityOutstanding(
    masterLeaseId: string,
    manager: EntityManager,
  ): Promise<number> {
    const expenses = await manager.getRepository(Expense).find({
      where: {
        masterLeaseId,
        status: Not(In([ExpenseStatus.VOID, ExpenseStatus.PAID])),
      },
      relations: { items: true },
    });
    return expenses.reduce(
      (sum, expense) =>
        addMoney(
          sum,
          ...expense.items
            .filter((item) => item.category === ExpenseCategory.UTILITY)
            .map((item) => item.amount),
        ),
      0,
    );
  }
}
