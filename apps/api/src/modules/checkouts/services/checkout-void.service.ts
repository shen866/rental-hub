import { voidInspection } from '../../inspections';
import { DepositService, KeyDepositsService } from '../../deposit-accounts';
import { LeaseLifecycleService } from '../../leases';
import { SettlementBillService, type DepositBillSnapshot } from '../../bills';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, MoreThanOrEqual, Not } from 'typeorm';
import { ApartmentManagementService } from '../../master-leases';
import { RoomLifecycleService } from '../../rental-properties';
import { MasterLeaseLifecycleService } from '../../master-leases';
import {
  LandlordDepositTransaction,
  LandlordDepositTransactionType,
} from '../../deposit-accounts/entities/landlord-deposit-transaction.entity';
import { Disbursement } from '../../expenses/entities/disbursement.entity';
import {
  Checkout,
  CheckoutStatus,
} from '../../inspections/entities/checkout.entity';
import { Settlement, SettlementStatus } from '../entities/settlement.entity';
import { CheckoutQueryService } from './checkout-query.service';
import { AuditService } from '../../audit';
import { assertCheckoutManage, CheckoutAccess } from './checkout-access';

/** 作废复原合同、房间和账款，有净现金流水时整笔拒绝。 */
@Injectable()
export class CheckoutVoidService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly deposits: DepositService,
    private readonly leaseLifecycle: LeaseLifecycleService,
    private readonly settlementBills: SettlementBillService,
    private readonly keyDeposits: KeyDepositsService,
    private readonly apartmentsService: ApartmentManagementService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly masterLeaseLifecycle: MasterLeaseLifecycleService,
    private readonly checkoutQueries: CheckoutQueryService,
    private readonly audit: AuditService,
  ) {}

  async void(
    id: string,
    reason: string,
    actorId: string,
    access: CheckoutAccess,
  ) {
    await this.dataSource.transaction(async (manager) => {
      // 锁定验收单后再校验，避免重复作废。
      const checkout = await manager.getRepository(Checkout).findOne({
        select: {
          id: true,
          leaseId: true,
          masterLeaseId: true,
          status: true,
          createdAt: true,
          settlementBillIds: true,
        },
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!checkout) throw new NotFoundException('验收单不存在');
      assertCheckoutManage(checkout, access);
      if (checkout.leaseId && checkout.status !== CheckoutStatus.SETTLED)
        throw new BadRequestException('仅已结算的租客验收单可以作废');
      if (
        checkout.status !== CheckoutStatus.SETTLED &&
        checkout.status !== CheckoutStatus.INSPECTED
      ) {
        throw new BadRequestException('仅待结算或已结算的验收单可以作废');
      }

      const settlementRepo = manager.getRepository(Settlement);
      const settlement = await settlementRepo.findOne({
        where: { checkoutId: id, status: Not(SettlementStatus.VOID) },
      });
      if (checkout.leaseId) {
        if (
          settlement?.mergedBills?.length &&
          settlement.settlementNetAmount !== 0
        )
          throw new BadRequestException('合并结算已发生现金收付，不能作废退租');
        await this.revertLeaseTermination(checkout, actorId, manager);
        for (const prior of settlement?.mergedBills ?? [])
          await this.settlementBills.restoreMergedBill(
            manager,
            checkout.leaseId,
            prior,
          );
      } else if (checkout.masterLeaseId) {
        await this.revertMasterLeaseTermination(checkout, manager);
      }

      if (settlement) {
        await settlementRepo.update(settlement.id, {
          status: SettlementStatus.VOID,
          voidedAt: new Date(),
          voidReason: reason,
        });
      }
      await voidInspection(manager, id);

      await this.audit.record(
        {
          action: 'checkout.void',
          actorId,
          targetType: 'checkout',
          targetId: id,
          details: { reason },
        },
        manager,
      );
    });

    return this.checkoutQueries.getById(id, access);
  }

  /** 租客侧回退：先严格恢复租约与房间，再对称补偿结算账单及押金流水。 */
  private async revertLeaseTermination(
    checkout: Checkout,
    actorId: string,
    manager: EntityManager,
  ) {
    const roomId = await this.leaseLifecycle.restoreAfterTerminationVoid(
      manager,
      checkout.leaseId!,
    );
    await this.roomLifecycle.restoreOccupiedRoom(manager, roomId);

    // 结算账单强制作废（条目清零、总额清零；已发生的收款/退付流水保留留痕）
    for (const billId of checkout.settlementBillIds ?? []) {
      await this.settlementBills.voidSettlementBill(billId, manager);
    }
    // 结算时并入尾期水电的待抄表周期账单对称恢复
    await this.settlementBills.restoreSupersededUtilityBills(
      checkout.leaseId!,
      manager,
    );
    await this.settlementBills.restoreUnusedAdvances(
      checkout.leaseId!,
      checkout.id,
      actorId,
      manager,
    );
    await this.deposits.reverseCheckoutRefunds(checkout.id, manager);
    const [snapshot] = await manager.query<
      { snapshots: DepositBillSnapshot[] }[]
    >(
      'SELECT snapshots FROM checkout_deposit_snapshots WHERE "checkoutId"=$1',
      [checkout.id],
    );
    await this.settlementBills.restoreDepositBills(
      snapshot?.snapshots ?? [],
      manager,
    );
    await this.keyDeposits.reverseCheckout(checkout.id, manager);
  }

  /** 房东侧回退：无本次终止现金流才可恢复合同、当前合同指针与房态。 */
  private async revertMasterLeaseTermination(
    checkout: Checkout,
    manager: EntityManager,
  ) {
    const restored =
      await this.masterLeaseLifecycle.restoreAfterTerminationVoid(
        manager,
        checkout.masterLeaseId!,
      );
    await this.assertMasterLeaseCashRevertible(checkout, manager);
    await this.apartmentsService.restore(manager, restored.restoredMasterLease);
  }

  /** 本次终止后的付款与押金清算无法对称回退，必须在父合同锁内拒绝作废。 */
  private async assertMasterLeaseCashRevertible(
    checkout: Checkout,
    manager: EntityManager,
  ) {
    const occurredAt = MoreThanOrEqual(checkout.createdAt);
    const disbursement = await manager.getRepository(Disbursement).findOne({
      where: {
        expense: { masterLeaseId: checkout.masterLeaseId! },
        createdAt: occurredAt,
      },
      select: { id: true },
    });
    const depositTransaction = await manager
      .getRepository(LandlordDepositTransaction)
      .findOne({
        where: {
          landlordDeposit: { masterLeaseId: checkout.masterLeaseId! },
          type: In([
            LandlordDepositTransactionType.DEDUCT,
            LandlordDepositTransactionType.RECOVER,
          ]),
          createdAt: occurredAt,
        },
        select: { id: true },
      });
    if (disbursement || depositTransaction)
      throw new BadRequestException('本次退房已发生付款或押金清算，不能作废');
  }
}
