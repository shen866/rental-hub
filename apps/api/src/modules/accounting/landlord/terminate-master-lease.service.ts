import { businessToday, dateKeyOf } from '../../../common/utils/date.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { depositAvailable, subMoney } from '../../../common/utils/money.util';
import { ApartmentManagementService } from '../../master-leases';
import { LandlordCheckoutService } from '../../checkouts';
import { Checkout } from '../../inspections/entities/checkout.entity';
import { Settlement } from '../../checkouts/entities/settlement.entity';
import { MasterLeaseExpenseSettlementService } from '../../expenses';
import { LeaseQueryService } from '../../leases';
import {
  TerminateMasterLeaseDto,
  MasterLeaseLifecycleService,
  MasterLeasesService,
} from '../../master-leases';
import {
  MasterLeaseStatus,
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
} from '../../master-leases/entities/master-lease.entity';
import {
  LandlordDepositService,
  SettleLandlordDepositService,
} from '../../deposit-accounts';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

/** 退房结果 */
export type TerminateMasterLeaseResult = {
  masterLease: MasterLease;
  checkout: Checkout;
  settlement: Settlement;
};

export type TerminateMasterLeaseOptions = {
  /** 强制清退任务重试时允许继续执行已锁定的合同（普通端点不允许） */
  allowTerminating?: boolean;
};

/**
 * 退房编排（masterLease.terminate，§5.4）：
 * 前置校验（合同生效 + 公寓无生效租约，否则 409 返回待清租约列表）→
 * 房东侧验收单 → 结清未结应付 → 押金清算 → 结算快照 →
 * 验收单/结算单 SETTLED、合同 TERMINATED、公寓终止。
 * 验收单、结算单由 checkouts 服务写入；应付结算由 expenses 服务完成。
 */
@Injectable()
export class TerminateMasterLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeasesService: MasterLeasesService,
    private readonly apartmentsService: ApartmentManagementService,
    private readonly landlordCheckout: LandlordCheckoutService,
    private readonly leaseQueries: LeaseQueryService,
    private readonly expenseSettlement: MasterLeaseExpenseSettlementService,
    private readonly landlordDepositService: LandlordDepositService,
    private readonly settleDeposit: SettleLandlordDepositService,
    private readonly masterLeaseLifecycle: MasterLeaseLifecycleService,
    private readonly outbox: OutboxPublisher,
  ) {}

  async execute(
    id: string,
    dto: TerminateMasterLeaseDto,
    operatorId: string,
    options?: TerminateMasterLeaseOptions,
  ): Promise<TerminateMasterLeaseResult> {
    if (dto.paymentAmount && !dto.paymentMethod) {
      throw new BadRequestException('结清应付时必须指定付款方式');
    }

    const { checkoutId, settlementId } = await this.dataSource.transaction(
      async (manager) => {
        // 状态判断、占用检查和资金副作用均在父合同锁内，拦截并发重复退房。
        const masterLease = await manager.getRepository(MasterLease).findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!masterLease) throw new NotFoundException('拿房合同不存在');
        if (
          masterLease.performanceStatus === 'ENDED' ||
          masterLease.exitMethod === 'HANDOVER' ||
          !EFFECTIVE_MASTER_LEASE_STATUSES.includes(masterLease.status) ||
          (masterLease.isTerminating && !options?.allowTerminating)
        ) {
          throw new BadRequestException('仅生效中的拿房合同可以退房');
        }
        await this.assertNoBlockingLeases(masterLease);
        const checkout = await this.landlordCheckout.createInspectedCheckout(
          {
            masterLeaseId: id,
            inspectionNote: dto.inspectionNote ?? null,
            damageDeduction: dto.damageDeduction ?? 0,
          },
          manager,
        );
        const outstanding = await this.expenseSettlement.settleUpToTermination(
          id,
          {
            paymentAmount: dto.paymentAmount,
            paymentMethod: dto.paymentMethod,
          },
          operatorId,
          manager,
        );
        const depositSettlement = await this.settleDepositByInspection(
          id,
          dto,
          operatorId,
          manager,
        );
        const settlement = await this.landlordCheckout.createSettlementSnapshot(
          {
            checkoutId: checkout.id,
            damageDeduction: dto.damageDeduction ?? 0,
            outstanding,
            depositSettlement,
          },
          manager,
        );
        await this.finalizeTermination(masterLease, checkout.id, manager);
        await this.recordCheckoutSettledEvent(id, checkout.id, manager);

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
    const blockingLeases = await this.leaseQueries.findOccupyingByApartment(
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

  /** 步骤 5/6：验收单 SETTLED、合同 TERMINATED、公寓终止并释放房间 */
  private async finalizeTermination(
    masterLease: MasterLease,
    checkoutId: string,
    manager: EntityManager,
  ): Promise<void> {
    await this.landlordCheckout.settleCheckout(checkoutId, manager);
    await this.masterLeaseLifecycle.completeTermination(
      manager,
      masterLease.id,
      dateKeyOf(masterLease.endDate) < businessToday()
        ? MasterLeaseStatus.EXPIRED
        : MasterLeaseStatus.TERMINATED,
    );
    await this.apartmentsService.close(manager, masterLease, 'RETURN');
  }

  /** 域事件：退房结算完成（MasterLeaseTerminated 由生命周期服务发布） */
  private async recordCheckoutSettledEvent(
    masterLeaseId: string,
    checkoutId: string,
    manager: EntityManager,
  ): Promise<void> {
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
}
