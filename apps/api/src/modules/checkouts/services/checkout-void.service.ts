import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { startOfDay } from '../../../common/utils/date.util';
import { RoomLifecycleService, ApartmentsService } from '../../apartments';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { BillItem } from '../../bills/entities/bill-item.entity';
import { DepositTransaction } from '../../leases/entities/deposit-transaction.entity';
import { Lease, LeaseStatus } from '../../leases/entities/lease.entity';
import { DepositService } from '../../leases';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';
import { Checkout, CheckoutStatus } from '../entities/checkout.entity';
import { Settlement, SettlementStatus } from '../entities/settlement.entity';
import { CheckoutQueryService } from './checkout-query.service';

/**
 * 结算作废（B-8 / F-19）：结算单置 VOID（留痕）→ 验收单置 VOID →
 * 结算账单作废、押金退付流水负冲 → 租约/合同回退至结算前状态、房间回退非 VACANT →
 * 允许重新结算生成新结算单。
 * 口径：仅回退状态机与押金流水；已发生的收款/退付流水保留留痕。
 */
@Injectable()
export class CheckoutVoidService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
    private readonly apartmentsService: ApartmentsService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly checkoutQueries: CheckoutQueryService,
  ) {}

  async void(id: string, reason: string) {
    await this.dataSource.transaction(async (manager) => {
      // 锁定验收单行后再校验状态，拦截并发重复作废（否则押金退付流水会被双倍负冲）
      const checkout = await manager.getRepository(Checkout).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!checkout) throw new NotFoundException('验收单不存在');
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

      if (checkout.leaseId) {
        await this.revertLeaseTermination(checkout, manager);
      } else if (checkout.masterLeaseId) {
        await this.revertMasterLeaseTermination(checkout, manager);
      }
    });

    return this.checkoutQueries.getById(id);
  }

  /** 租客侧回退：结算账单作废、押金退付流水负冲、租约回退生效；房间仅终止后释放过才回退占用 */
  private async revertLeaseTermination(
    checkout: Checkout,
    manager: EntityManager,
  ) {
    // 结算账单强制作废（条目清零、总额清零；已发生的收款/退付流水保留留痕）
    if (checkout.settlementBillId) {
      await manager
        .getRepository(BillItem)
        .update({ billId: checkout.settlementBillId }, { amount: 0 });
      await manager.getRepository(Bill).update(checkout.settlementBillId, {
        status: BillStatus.VOID,
        totalAmount: 0,
      });
    }
    await this.reverseDepositRefunds(checkout.id, manager);

    // 锁定租约行后回退，与 terminateLease 的加锁顺序一致，串行化并发结算/作废
    const lease = await manager.getRepository(Lease).findOne({
      where: { id: checkout.leaseId! },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      !lease ||
      (lease.status !== LeaseStatus.TERMINATED &&
        lease.status !== LeaseStatus.TERMINATING)
    )
      return;
    // 不定期租约（无结束日）回退为 ACTIVE；固定期限按结束日是否已过判定
    const restored =
      lease.endDate !== null &&
      startOfDay(lease.endDate).isBefore(startOfDay(new Date()), 'day')
        ? LeaseStatus.EXPIRED
        : LeaseStatus.ACTIVE;
    await manager.getRepository(Lease).update(lease.id, {
      status: restored,
      terminatedAt: null,
    });
    // 仅已终止（结算完成）的退租释放过房间；退租中作废时房间本仍占用
    if (lease.status === LeaseStatus.TERMINATED) {
      await this.roomLifecycle.restoreOccupiedRoom(manager, lease.roomId);
    }
  }

  /** 按验收单负冲本次押金退付流水（负金额留痕），押金恢复可用后允许重新结算。 */
  private async reverseDepositRefunds(
    checkoutId: string,
    manager: EntityManager,
  ) {
    const transactions = await manager
      .getRepository(DepositTransaction)
      .find({ where: { checkoutId } });
    for (const transaction of transactions) {
      if (transaction.amount <= 0) continue;
      await this.depositService.recordTransaction(
        {
          depositId: transaction.depositId,
          type: transaction.type,
          amount: -transaction.amount,
          method: transaction.method ?? null,
          checkoutId,
          note: '结算作废冲回',
        },
        manager,
      );
    }
  }

  /** 房东侧回退：合同回退生效、恢复当前合同指针、房间回退占用 */
  private async revertMasterLeaseTermination(
    checkout: Checkout,
    manager: EntityManager,
  ) {
    // 锁定合同行后回退，与终止拿房合同的加锁顺序一致，串行化并发结算/作废
    const masterLease = await manager.getRepository(MasterLease).findOne({
      where: { id: checkout.masterLeaseId! },
      lock: { mode: 'pessimistic_write' },
    });
    if (!masterLease || masterLease.status !== MasterLeaseStatus.TERMINATED)
      return;
    const restored = startOfDay(masterLease.endDate).isBefore(
      startOfDay(new Date()),
      'day',
    )
      ? MasterLeaseStatus.EXPIRED
      : MasterLeaseStatus.ACTIVE;
    await manager.getRepository(MasterLease).update(masterLease.id, {
      status: restored,
      terminatedAt: null,
    });
    await this.apartmentsService.setCurrentMasterLease(
      masterLease.apartmentId,
      masterLease.id,
      manager,
    );
    // 房态防御性回退（仅仍为 VACANT 的房间；避免误伤已入住/维护中房间）
    await this.roomLifecycle.restoreVacantRooms(
      manager,
      masterLease.apartmentId,
    );
  }
}
