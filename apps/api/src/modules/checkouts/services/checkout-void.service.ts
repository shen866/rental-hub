import { KeyDepositsService } from '../../leases';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, MoreThanOrEqual } from 'typeorm';
import { RoomLifecycleService, ApartmentsService } from '../../apartments';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { SettlementBillService } from '../../bills';
import { LeaseStatus } from '../../leases/entities/lease.entity';
import { DepositService, LeaseLifecycleService } from '../../leases';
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

/**
 * 结算作废（B-8 / F-19）：先锁定并恢复租约/合同与房间，再补偿账单和押金流水，
 * 最后将结算单、验收单置 VOID（留痕），允许重新结算生成新结算单。
 * 口径：仅无现金阻碍时回退状态机与押金流水；结算账单有收退款、房东侧有本次付款或押金清算时整笔拒绝。
 * 任一补偿失败都会抛出并回滚整个公开入口事务，不允许只留下 VOID 单据。
 */
@Injectable()
export class CheckoutVoidService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
    private readonly apartmentsService: ApartmentsService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly leaseLifecycle: LeaseLifecycleService,
    private readonly masterLeaseLifecycle: MasterLeaseLifecycleService,
    private readonly settlementBills: SettlementBillService,
    private readonly checkoutQueries: CheckoutQueryService,
    private readonly audit: AuditService,
    private readonly keyDeposits: KeyDepositsService,
  ) {}

  async void(
    id: string,
    reason: string,
    actorId: string,
    access: CheckoutAccess,
  ) {
    await this.dataSource.transaction(async (manager) => {
      // 锁定验收单行后再校验状态，拦截并发重复作废（否则押金退付流水会被双倍负冲）
      const checkout = await manager.getRepository(Checkout).findOne({
        select: {
          id: true,
          leaseId: true,
          masterLeaseId: true,
          status: true,
          createdAt: true,
          settlementBillIds: true,
          depositBillSnapshots: true,
        },
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!checkout) throw new NotFoundException('验收单不存在');
      assertCheckoutManage(checkout, access);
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
      // 先锁定并恢复合同及资源；不可恢复状态必须在任何单据/资金写入前失败。
      if (checkout.leaseId) {
        await this.revertLeaseTermination(checkout, manager);
      } else if (checkout.masterLeaseId) {
        await this.revertMasterLeaseTermination(checkout, manager);
      }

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

  /** 租客侧回退：先严格恢复租约与房间，再对称补偿结算账单及押金流水。 */
  private async revertLeaseTermination(
    checkout: Checkout,
    manager: EntityManager,
  ) {
    const restored = await this.leaseLifecycle.restoreAfterTerminationVoid(
      manager,
      checkout.leaseId!,
    );
    if (
      restored.previousStatus === LeaseStatus.TERMINATED ||
      restored.previousStatus === LeaseStatus.TERMINATED_EARLY
    ) {
      await this.restoreOccupiedRoomStrict(manager, restored.roomId);
    }

    // 结算账单强制作废（条目清零、总额清零；已发生的收款/退付流水保留留痕）
    for (const billId of checkout.settlementBillIds ?? []) {
      await this.settlementBills.voidSettlementBill(billId, manager);
    }
    // 结算时并入尾期水电的待抄表周期账单对称恢复
    await this.settlementBills.restoreSupersededUtilityBills(
      checkout.leaseId!,
      manager,
    );
    await this.depositService.reverseCheckoutRefunds(checkout.id, manager);
    await this.settlementBills.restoreDepositBills(
      checkout.depositBillSnapshots ?? [],
      manager,
    );
    await this.keyDeposits.reverseCheckout(checkout.id, manager);
  }

  /**
   * 仅允许把本次退租释放且仍为 VACANT 的房间恢复为 OCCUPIED；已重新出租则拒绝作废。
   * 行锁前置校验与写后校验共同把条件更新 affected=0 转成事务异常。
   */
  private async restoreOccupiedRoomStrict(
    manager: EntityManager,
    roomId: string,
  ): Promise<void> {
    const roomRepo = manager.getRepository(Room);
    const room = await roomRepo.findOne({
      where: { id: roomId },
      lock: { mode: 'pessimistic_write' },
    });
    if (room?.status !== RoomStatus.VACANT) {
      throw new ConflictException(
        '房间已被重新出租，不能恢复历史租约，退租作废已回滚',
      );
    }
    await this.roomLifecycle.restoreOccupiedRoom(manager, roomId);
    const restoredRoom = await roomRepo.findOne({ where: { id: roomId } });
    if (restoredRoom?.status !== RoomStatus.OCCUPIED) {
      throw new ConflictException('房间恢复在租失败，退租作废已回滚');
    }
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
