import type { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  DeepPartial,
  EntityManager,
  In,
  LessThan,
  LessThanOrEqual,
  Repository,
  Raw,
} from 'typeorm';
import {
  businessToday,
  dateKeyOf,
  businessDateStart,
  startOfDay,
} from '../../../common/utils/date.util';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { RoomLifecycleService } from '../../apartments';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
  LeaseStatus,
  OCCUPYING_LEASE_STATUSES,
  TRANSFER_OUT_STATUSES,
} from '../entities/lease.entity';

import { LeaseFee } from '../entities/lease-fee.entity';

type ExpirableLease = { status: LeaseStatus; endDate: Date | null };

export type LeaseWithExpiredFlag<T> = T & { hasExpired: boolean };

/**
 * 租约生命周期（到期派生标记 + 到期分流）。
 *
 * 到期分流（F-21 自动续租）：结束日已过的生效租约在每日定时任务里二选一——
 * - 开启自动续租 → 转入「不定期」：清空 endDate，原结束日落 originalEndDate 留痕，状态转为 RENEWING（续约中）；
 * - 关闭自动续租 → 转为 EXPIRED（仍占用房间，出账到退租为止）。
 */
@Injectable()
export class LeaseLifecycleService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxPublisher,
    private readonly roomLifecycle: RoomLifecycleService,
  ) {}

  /** 锁定原租约，恢复退租结算前的合同状态。 */
  async restoreAfterTerminationVoid(
    manager: EntityManager,
    leaseId: string,
  ): Promise<string> {
    const lease = await manager.getRepository(Lease).findOne({
      where: { id: leaseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!lease) throw new NotFoundException('租约不存在，无法作废退租');
    if (lease.status === LeaseStatus.RENEWED) {
      throw new ConflictException('租约已续租，不能作废原退租并恢复合同');
    }
    if (
      lease.status !== LeaseStatus.TERMINATED &&
      lease.status !== LeaseStatus.TERMINATED_EARLY
    ) {
      throw new ConflictException(
        `租约当前状态 ${lease.status} 不允许恢复，不能作废退租`,
      );
    }
    if (
      await manager
        .getRepository(Lease)
        .existsBy({ transferFromLeaseId: leaseId })
    ) {
      throw new ConflictException('换房新约已签订，不能单独作废旧约结算');
    }
    const previousStatus = lease.status;
    const restored =
      lease.endDate !== null &&
      startOfDay(lease.endDate).isBefore(startOfDay(businessDateStart()), 'day')
        ? LeaseStatus.EXPIRED
        : lease.endDate === null
          ? LeaseStatus.RENEWING
          : LeaseStatus.ACTIVE;
    const result = await manager.getRepository(Lease).update(
      { id: lease.id, status: previousStatus },
      {
        status: restored,
        terminatedAt: null,
      },
    );
    if (result.affected !== 1) {
      throw new ConflictException('租约状态已变化，退租作废已回滚');
    }
    return lease.roomId;
  }

  /** 锁定公寓内仍占用房间的租约并标记交割，保留合同、房态与租客资金流水。 */
  async handOverApartment(manager: EntityManager, apartmentId: string) {
    const repo = manager.getRepository(Lease);
    const leases = await repo
      .createQueryBuilder('lease')
      .innerJoinAndSelect('lease.room', 'room')
      .innerJoinAndSelect('lease.tenant', 'tenant')
      .where('room.apartmentId = :apartmentId', { apartmentId })
      .andWhere('lease.status IN (:...statuses)', {
        statuses: OCCUPYING_LEASE_STATUSES,
      })
      .orderBy('lease.id', 'ASC')
      .setLock('pessimistic_write', undefined, ['lease'])
      .getMany();
    if (leases.some((lease) => lease.checkoutPlan))
      throw new ConflictException(
        '有租约已登记退租，请先结算或取消退租计划再交割',
      );
    if (leases.length)
      await repo.update(
        { id: In(leases.map((lease) => lease.id)) },
        { status: LeaseStatus.HANDED_OVER },
      );
    return leases;
  }

  /** 首期账单全额核销后激活租约；部分收款、冲正及其他账单不会触发。 */
  async activateAfterInitialPayment(
    manager: EntityManager,
    leaseId: string,
  ): Promise<void> {
    const lease = await manager.getRepository(Lease).findOne({
      where: { id: leaseId, status: LeaseStatus.PENDING_PAYMENT },
      lock: { mode: 'pessimistic_write' },
    });
    if (!lease) return;
    await this.roomLifecycle.assertOccupied(manager, lease.roomId);
    await manager.getRepository(Lease).update(leaseId, {
      status: LeaseStatus.ACTIVE,
      reservedUntil: null,
    });
    await this.outbox.record(
      {
        eventType: DomainEventType.LeaseActivated,
        aggregateType: AggregateType.Lease,
        aggregateId: leaseId,
        payload: { leaseId },
      },
      manager,
    );
  }

  /** 已过期判定：仅「有固定结束日且已过结束日」的生效租约；不定期租约（endDate 为 null）永不过期 */
  hasExpired(
    lease: ExpirableLease,
    today: Date = businessDateStart(),
  ): boolean {
    if (lease.endDate === null) return false;
    return (
      lease.status === LeaseStatus.ACTIVE &&
      startOfDay(today).isAfter(startOfDay(lease.endDate), 'day')
    );
  }

  withLeaseExpiredFlag<T extends ExpirableLease>(
    leases: T[],
    today: Date = businessDateStart(),
  ): LeaseWithExpiredFlag<T>[] {
    return leases.map((lease) => ({
      ...lease,
      hasExpired: this.hasExpired(lease, today),
    }));
  }

  /** 写入或清除退租意向，调用方持有租约行锁。 */
  async setCheckoutPlan(
    manager: EntityManager,
    leaseId: string,
    checkoutPlan: LeaseCheckoutPlanDto | null,
  ): Promise<void> {
    if (!checkoutPlan) {
      await manager.query(
        'DELETE FROM lease_checkout_plans WHERE "leaseId"=$1',
        [leaseId],
      );
      return;
    }
    await manager.query(
      `INSERT INTO lease_checkout_plans ("leaseId","terminateDate","terminationReason",inspection)
      VALUES ($1,$2,$3,$4) ON CONFLICT ("leaseId") DO UPDATE SET "terminateDate"=EXCLUDED."terminateDate",
      "terminationReason"=EXCLUDED."terminationReason",inspection=EXCLUDED.inspection`,
      [
        leaseId,
        checkoutPlan.terminateDate,
        checkoutPlan.terminationReason ?? null,
        checkoutPlan.inspection ?? null,
      ],
    );
  }

  /** 完成退租并区分正常到期与提前终止。 */
  async completeTermination(
    manager: EntityManager,
    leaseId: string,
    early = false,
    transferStartsOn?: string,
  ): Promise<void> {
    const pending = transferStartsOn && transferStartsOn > businessToday();
    const finalStatus = early
      ? LeaseStatus.TERMINATED_EARLY
      : LeaseStatus.TERMINATED;
    const pendingStatus = early
      ? LeaseStatus.TRANSFER_OUT_EARLY
      : LeaseStatus.TRANSFER_OUT;
    const result = await manager.getRepository(Lease).update(
      { id: leaseId, status: In(EFFECTIVE_LEASE_STATUSES) },
      {
        status: pending ? pendingStatus : finalStatus,
        ...(transferStartsOn && {
          endDate: startOfDay(transferStartsOn).subtract(1, 'day').toDate(),
        }),
        terminatedAt: pending
          ? null
          : transferStartsOn
            ? new Date(transferStartsOn + 'T00:00:00+08:00')
            : new Date(),
      },
    );
    if (!result.affected) {
      throw new BadRequestException('租约当前状态无法完成退租');
    }
    await this.setCheckoutPlan(manager, leaseId, null);
    if (pending) return;
    await this.outbox.record(
      {
        eventType: DomainEventType.LeaseTerminated,
        aggregateType: AggregateType.Lease,
        aggregateId: leaseId,
        payload: { leaseId },
      },
      manager,
    );
  }

  /** 按合约约定日期在同一事务内交接，停机补跑也保留实际生效边界。 */
  async completeDueHandovers(today: Date) {
    const day = dateKeyOf(today);
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Lease);
      const due = await repo.find({
        where: [
          { status: In(TRANSFER_OUT_STATUSES), endDate: LessThan(today) },
          {
            status: LeaseStatus.PENDING_START,
            startDate: LessThanOrEqual(today),
          },
        ],
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      for (const lease of due) {
        const entering = lease.status === LeaseStatus.PENDING_START;
        if (entering) {
          await repo.update(lease.id, { status: LeaseStatus.ACTIVE });
        } else {
          const terminatedAt = new Date(
            startOfDay(lease.endDate!).add(1, 'day').format('YYYY-MM-DD') +
              'T00:00:00+08:00',
          );
          await repo.update(lease.id, {
            status:
              lease.status === LeaseStatus.TRANSFER_OUT_EARLY
                ? LeaseStatus.TERMINATED_EARLY
                : LeaseStatus.TERMINATED,
            terminatedAt,
          });
          await this.roomLifecycle.releaseTransferredRoom(
            manager,
            lease.roomId,
            terminatedAt,
          );
        }
        await this.outbox.record(
          {
            eventType: entering
              ? DomainEventType.LeaseActivated
              : DomainEventType.LeaseTerminated,
            aggregateType: AggregateType.Lease,
            aggregateId: lease.id,
            payload: { leaseId: lease.id },
          },
          manager,
        );
      }
      await this.roomLifecycle.completeDueMoveIns(manager, day);
    });
  }

  /** 建立在住租约快照，起始账期由已校验的接续资料指定。 */
  async createImportedLease(
    manager: EntityManager,
    snapshot: Omit<
      DeepPartial<Lease>,
      'id' | 'status' | 'checkoutPlan' | 'importHandover'
    > &
      Pick<Lease, 'checkoutPlan' | 'importHandover'>,
    status = LeaseStatus.ACTIVE,
  ) {
    const { importHandover, checkoutPlan, ...terms } = snapshot;
    const lease = await manager
      .getRepository(Lease)
      .save({ autoRenew: true, ...terms, status });
    if (importHandover)
      await this.saveImportHandover(manager, lease.id, importHandover);
    if (checkoutPlan)
      await this.setCheckoutPlan(manager, lease.id, checkoutPlan);
    return Object.assign(lease, { importHandover, checkoutPlan });
  }

  /** 更新迁入核对时允许调整的租约字段。 */
  async updateImportedLease(
    manager: EntityManager,
    id: string,
    changes: Partial<
      Pick<
        Lease,
        | 'rentAmount'
        | 'endDate'
        | 'waterUnitPrice'
        | 'powerUnitPrice'
        | 'importHandover'
      >
    >,
  ) {
    const { importHandover, ...terms } = changes;
    if (Object.keys(terms).length)
      await manager.getRepository(Lease).update(id, terms);
    if (importHandover !== undefined)
      await this.saveImportHandover(manager, id, importHandover);
  }

  private saveImportHandover(
    manager: EntityManager,
    id: string,
    handover: Lease['importHandover'],
  ) {
    return manager.query('SELECT save_lease_import_handover($1,$2::jsonb)', [
      id,
      handover,
    ]);
  }

  addImportedFee(
    manager: EntityManager,
    leaseId: string,
    fee: Pick<LeaseFee, 'type' | 'name' | 'amount'>,
  ) {
    return manager.getRepository(LeaseFee).save({ leaseId, ...fee });
  }

  updateImportedFeeAmount(manager: EntityManager, id: string, amount: number) {
    return manager.getRepository(LeaseFee).update(id, { amount });
  }

  /**
   * 到期自动续租（幂等）：结束日已过且开启自动续租的生效租约 → 转为不定期租约。
   * 不定期租约 endDate 为 null，不会再次命中；停机跨天后补跑同样只处理一次。
   */
  async autoRenewExpiredLeases(
    today: Date = businessDateStart(),
  ): Promise<{ renewedCount: number; leaseIds: string[] }> {
    const candidates = await this.leasesRepository.find({
      where: {
        status: LeaseStatus.ACTIVE,
        autoRenew: true,
        endDate: LessThan(startOfDay(today).toDate()),
      },
      select: { id: true, endDate: true, importHandover: true },
    });
    if (candidates.length === 0) return { renewedCount: 0, leaseIds: [] };

    const renewedAt = new Date();
    const renewedIds: string[] = [];
    await this.dataSource.transaction(async (manager) => {
      for (const candidate of candidates) {
        if (!candidate.endDate) continue;
        if (
          candidate.importHandover &&
          candidate.importHandover.managementStatus !== 'MANAGED'
        )
          continue;
        // 候选读取后可能已退租或续租；仅状态与结束日均未变化时才转不定期。
        const updated = await manager.getRepository(Lease).update(
          {
            id: candidate.id,
            status: LeaseStatus.ACTIVE,
            autoRenew: true,
            endDate: candidate.endDate,
          },
          {
            status: LeaseStatus.RENEWING,
            endDate: null,
            originalEndDate: candidate.endDate,
            autoRenewedAt: renewedAt,
          },
        );
        if (!updated.affected) continue;
        renewedIds.push(candidate.id);
        await this.outbox.record(
          {
            eventType: DomainEventType.LeaseAutoRenewed,
            aggregateType: AggregateType.Lease,
            aggregateId: candidate.id,
            payload: { leaseId: candidate.id },
          },
          manager,
        );
      }
    });

    return {
      renewedCount: renewedIds.length,
      leaseIds: renewedIds,
    };
  }

  /**
   * 到期未续：关闭自动续租且已过结束日的生效租约 → EXPIRED
   * （仍占用房间、继续出账，等待退租结算释放）。
   */
  async expireLeases(
    today: Date = businessDateStart(),
  ): Promise<{ expiredCount: number }> {
    const result = await this.leasesRepository.update(
      {
        status: LeaseStatus.ACTIVE,
        autoRenew: false,
        endDate: LessThan(startOfDay(today).toDate()),
        id: Raw(
          () =>
            `NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=leases.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED')`,
        ),
      },
      { status: LeaseStatus.EXPIRED },
    );
    return { expiredCount: result.affected ?? 0 };
  }
}
