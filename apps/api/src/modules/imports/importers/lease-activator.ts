import { BadRequestException, Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { EntityManager, In, Not } from 'typeorm';
import { subMoney } from '../../../common/utils/money.util';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { BillingEngineService, PaymentsService } from '../../bills';
import { DepositTransactionType } from '../../leases/entities/deposit-transaction.entity';
import { DepositType } from '../../leases/entities/deposit.entity';
import { DepositService } from '../../leases';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
  LeaseStatus,
} from '../../leases/entities/lease.entity';
import { HistoryLeaseCommand } from '../types/history-row.type';
import { dateKeyOf } from '../validators/history-row.validator';
import { ImportContext, ImportStats, LeaseEntry } from './import-context.model';

dayjs.extend(utc);

@Injectable()
export class LeaseActivator {
  constructor(
    private readonly billingEngine: BillingEngineService,
    private readonly paymentsService: PaymentsService,
    private readonly depositService: DepositService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /**
   * 逐房间处理：按 startDate 升序，逐段激活租约 →（如需要）生成押金/周期账单并收款 →
   * 非最新段随即置 TERMINATED，保证同房间任意时刻最多一份生效租约（唯一部分索引）。
   */
  async processRooms(
    manager: EntityManager,
    context: ImportContext,
    operatorId: string,
    stats: ImportStats,
    generateBills: boolean,
  ): Promise<void> {
    const todayKey = dayjs.utc().format('YYYY-MM-DD');
    const entriesByRoom = new Map<string, LeaseEntry[]>();
    for (const entry of context.entries) {
      const group = entriesByRoom.get(entry.lease.roomId) ?? [];
      group.push(entry);
      entriesByRoom.set(entry.lease.roomId, group);
    }
    for (const [roomId, entries] of entriesByRoom) {
      const sorted = [...entries].sort(
        (a, b) => a.command.startDate.getTime() - b.command.startDate.getTime(),
      );
      const keeper = sorted[sorted.length - 1];
      const keeperEnded = dateKeyOf(keeper.command.endDate) < todayKey;
      const alreadyOpenEnded = keeper.lease.endDate === null;
      const shouldAutoRenew = keeperEnded && !alreadyOpenEnded;

      for (const entry of sorted) {
        if (entry.isNew) {
          await this.activateAndBill(
            manager,
            entry,
            operatorId,
            stats,
            generateBills,
          );
        }
        if (entry === keeper) continue;
        await this.flipLeaseStatus(manager, entry, false);
      }

      if (shouldAutoRenew) {
        await this.autoRenewImportedLease(
          manager,
          keeper,
          operatorId,
          stats,
          generateBills,
        );
      } else {
        await this.flipLeaseStatus(
          manager,
          keeper,
          !keeperEnded || alreadyOpenEnded,
        );
      }

      await this.flipRoomStatus(
        manager,
        context,
        roomId,
        !keeperEnded || alreadyOpenEnded || shouldAutoRenew,
      );
    }
  }

  /**
   * 激活租约；generateBills 为 true 时再生成押金账单 + 历史周期账单并全额收款，
   * 为 false 时仅记录押金（不生成账单，收款情况未知保持 UNPAID）。
   */
  private async activateAndBill(
    manager: EntityManager,
    entry: LeaseEntry,
    operatorId: string,
    stats: ImportStats,
    generateBills: boolean,
  ): Promise<void> {
    await manager
      .getRepository(Lease)
      .update(entry.lease.id, { status: LeaseStatus.ACTIVE });

    const lease = await manager.getRepository(Lease).findOneOrFail({
      where: { id: entry.lease.id },
      relations: { fees: true },
    });
    lease.startDate = entry.command.startDate;
    lease.endDate = entry.command.endDate;

    if (!generateBills) {
      stats.deposits += await this.recordDeposits(
        manager,
        lease,
        entry.command,
        operatorId,
      );
      return;
    }

    const depositBills = await this.createDepositBills(
      manager,
      lease,
      entry.command,
    );
    stats.deposits += depositBills;
    stats.bills += depositBills;
    const generated = await this.billingEngine.generateLeaseBills(
      lease,
      { skipIncompleteBills: true },
      manager,
    );
    stats.bills += generated.length;
    stats.payments += await this.payAllBills(manager, lease.id, operatorId);
  }

  /** 仅记录押金（不生成账单）：金额 > 0 才创建并写入已收流水（历史收款视为已收），返回押金记录数 */
  private async recordDeposits(
    manager: EntityManager,
    lease: Lease,
    command: HistoryLeaseCommand,
    operatorId: string,
  ): Promise<number> {
    const entries: Array<[DepositType, number]> = [
      [DepositType.ROOM, command.depositAmount],
      [DepositType.KEY, command.keyDepositAmount],
    ];
    const rows = entries.filter(([, amount]) => amount > 0);
    for (const [type, amount] of rows) {
      const deposit = await this.depositService.create(
        { leaseId: lease.id, type, amount },
        manager,
      );
      await this.depositService.recordTransaction(
        {
          depositId: deposit.id,
          type: DepositTransactionType.CHARGE,
          amount,
          operatorId,
          note: '历史数据导入（视为已收）',
        },
        manager,
      );
    }
    return rows.length;
  }

  /** 创建房间/钥匙押金账单（金额 > 0 才创建），返回押金账单数 */
  private async createDepositBills(
    manager: EntityManager,
    lease: Lease,
    command: HistoryLeaseCommand,
  ): Promise<number> {
    let count = 0;
    if (command.depositAmount > 0) {
      await this.billingEngine.createDepositBill(
        lease,
        DepositType.ROOM,
        command.depositAmount,
        manager,
      );
      count += 1;
    }
    if (command.keyDepositAmount > 0) {
      await this.billingEngine.createDepositBill(
        lease,
        DepositType.KEY,
        command.keyDepositAmount,
        manager,
      );
      count += 1;
    }
    return count;
  }

  /** 对租约全部未结清账单按剩余应收全额收款（方式：其他，收款日 = 出账日） */
  private async payAllBills(
    manager: EntityManager,
    leaseId: string,
    operatorId: string,
  ): Promise<number> {
    const bills = await manager.getRepository(Bill).find({
      where: {
        leaseId,
        status: Not(In([BillStatus.VOID, BillStatus.PAID])),
      },
      order: { billingDate: 'ASC' },
    });
    let count = 0;
    for (const bill of bills) {
      const remaining = subMoney(bill.totalAmount, bill.paidAmount);
      if (remaining <= 0) continue;
      if (bill.status === BillStatus.PENDING) {
        throw new BadRequestException('存在待抄表账单，不能收款');
      }
      await this.paymentsService.recordBillPayment(
        bill.id,
        operatorId,
        {
          amount: remaining,
          method: PaymentMethod.OTHER,
          paidAt: bill.billingDate,
          note: '历史数据导入',
        },
        manager,
      );
      count += 1;
    }
    return count;
  }

  /** 租约状态翻转：最新一段且未到期保持 ACTIVE，其余置 TERMINATED */
  private async flipLeaseStatus(
    manager: EntityManager,
    entry: LeaseEntry,
    keepEffective: boolean,
  ): Promise<void> {
    if (keepEffective) {
      if (entry.lease.status !== LeaseStatus.ACTIVE) {
        await manager
          .getRepository(Lease)
          .update(entry.lease.id, { status: LeaseStatus.ACTIVE });
      }
      return;
    }
    const isEffective = EFFECTIVE_LEASE_STATUSES.includes(entry.lease.status);
    if (entry.isNew || isEffective) {
      await manager.getRepository(Lease).update(entry.lease.id, {
        status: LeaseStatus.TERMINATED,
        terminatedAt: new Date(),
      });
    }
  }

  /**
   * 最新一段租约结束日已到 → 自动续租（转不定期）：
   * 清空 endDate（原结束日落 originalEndDate 留痕）、保持 ACTIVE、记录域事件，
   * 并补出续租期（结束日之后）的账单并记为已收（历史账期幂等跳过）。
   */
  private async autoRenewImportedLease(
    manager: EntityManager,
    keeper: LeaseEntry,
    operatorId: string,
    stats: ImportStats,
    generateBills: boolean,
  ): Promise<void> {
    const leaseId = keeper.lease.id;
    await manager.getRepository(Lease).update(leaseId, {
      status: LeaseStatus.ACTIVE,
      endDate: null,
      originalEndDate: keeper.command.endDate,
      autoRenewedAt: new Date(),
      terminatedAt: null,
    });
    await this.outbox.record(
      {
        eventType: DomainEventType.LeaseAutoRenewed,
        aggregateType: AggregateType.Lease,
        aggregateId: leaseId,
        payload: { leaseId },
      },
      manager,
    );

    if (!generateBills) return;

    const lease = await manager.getRepository(Lease).findOneOrFail({
      where: { id: leaseId },
      relations: { fees: true },
    });
    lease.startDate = keeper.command.startDate;
    lease.endDate = null;
    const generated = await this.billingEngine.generateLeaseBills(
      lease,
      { skipIncompleteBills: true },
      manager,
    );
    stats.bills += generated.length;
    stats.payments += await this.payAllBills(manager, leaseId, operatorId);
  }

  /** 房间状态翻转：有生效租约则占用，无则恢复空置 */
  private async flipRoomStatus(
    manager: EntityManager,
    context: ImportContext,
    roomId: string,
    occupies: boolean,
  ): Promise<void> {
    const room = context.roomById.get(roomId);
    if (!room) return;
    if (occupies && room.status === RoomStatus.VACANT) {
      await manager
        .getRepository(Room)
        .update(roomId, { status: RoomStatus.OCCUPIED });
    } else if (!occupies && room.status === RoomStatus.OCCUPIED) {
      await manager
        .getRepository(Room)
        .update(roomId, { status: RoomStatus.VACANT });
    }
  }
}
