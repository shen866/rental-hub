import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, MoreThanOrEqual } from 'typeorm';
import { RoomLifecycleService, ApartmentsService } from '../../apartments';
import { MasterLeaseLifecycleService } from '../../master-leases';
import {
  LandlordDepositTransaction,
  LandlordDepositTransactionType,
} from '../../master-leases/entities/landlord-deposit-transaction.entity';
import { Disbursement } from '../../expenses/entities/disbursement.entity';
import { Checkout, CheckoutStatus } from '../entities/checkout.entity';
import { Settlement, SettlementStatus } from '../entities/settlement.entity';
import { CheckoutQueryService } from './checkout-query.service';
import { AuditService } from '../../audit';
import { assertCheckoutManage, CheckoutAccess } from './checkout-access';

/** 房东侧在未发生付款或押金清算时可恢复合同并作废退房结算。 */
@Injectable()
export class CheckoutVoidService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly apartmentsService: ApartmentsService,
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
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!checkout) throw new NotFoundException('验收单不存在');
      assertCheckoutManage(checkout, access);
      if (checkout.leaseId || !checkout.masterLeaseId)
        throw new BadRequestException('租客退租结算完成后无法取消');
      if (
        checkout.status !== CheckoutStatus.SETTLED &&
        checkout.status !== CheckoutStatus.INSPECTED
      ) {
        throw new BadRequestException('仅待结算或已结算的验收单可以作废');
      }

      const settlementRepo = manager.getRepository(Settlement);
      const settlement = await settlementRepo.findOne({
        where: { checkoutId: id },
        order: { createdAt: 'DESC' },
      });
      await this.revertMasterLeaseTermination(checkout, manager);

      if (settlement && settlement.status !== SettlementStatus.VOID) {
        await settlementRepo.update(settlement.id, {
          status: SettlementStatus.VOID,
          voidedAt: new Date(),
          voidReason: reason,
        });
      }
      await manager.getRepository(Checkout).update(id, {
        status: CheckoutStatus.VOID,
      });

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
    await this.apartmentsService.restoreCurrentMasterLease(
      restored.apartmentId,
      checkout.masterLeaseId!,
      manager,
    );
    await this.apartmentsService.updateStatusFromMasterLease(
      restored.restoredMasterLease,
      manager,
    );
    await this.roomLifecycle.restoreExitedRooms(manager, restored.apartmentId);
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
