import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../../audit';
import { DataSource, EntityManager } from 'typeorm';
import {
  Lease,
  canSettleLease,
  rentChangesForVersion,
} from '../entities/lease.entity';
import { LeaseLifecycleService } from './lease-lifecycle.service';
import { RoomLifecycleService } from '../../rental-properties';
import {
  businessDateStart,
  dateKeyOf,
  startOfDay,
} from '../../../common/utils/date.util';
import { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import { TerminationReason } from '../../../shared/termination-reason.enum';
/** 原约及后续固定期承诺取最晚到期日，改状态或缩短展示日期不能免除原约责任。 */
export function terminationLiabilityEndDate(
  lease: Pick<Lease, 'endDate' | 'originalEndDate' | 'signedEndDate'> &
    Partial<Pick<Lease, 'id' | 'rentChanges' | 'termsVersionId'>>,
  asOf: Date = businessDateStart(),
) {
  const day = dateKeyOf(asOf);
  if (lease.id) {
    const agreements = rentChangesForVersion({ ...lease, id: lease.id });
    const current = agreements.findLast(
      (change) => change.endDate !== undefined && change.effectiveDate <= day,
    );
    if (current)
      return current.endDate ? startOfDay(current.endDate).toDate() : null;
    const pending = agreements.find((change) => change.endDate !== undefined);
    if (pending?.previousEndDate !== undefined)
      return pending.previousEndDate
        ? startOfDay(pending.previousEndDate).toDate()
        : null;
  }
  const dates = [
    lease.endDate,
    lease.originalEndDate,
    lease.signedEndDate,
  ].filter((date): date is Date => date != null);
  if (!dates.length) return null;
  return dates.reduce((latest, date) =>
    startOfDay(date).isAfter(startOfDay(latest), 'day') ? date : latest,
  );
}

/** 按约定期限判断提前解约；自动续约后仍可核对历史退租日期 */
export function isEarlyTermination(
  leaseEndDate: Date | null,
  terminateDate: Date,
): boolean {
  return (
    leaseEndDate !== null &&
    startOfDay(terminateDate).isBefore(startOfDay(leaseEndDate), 'day')
  );
}

/** 提前退租必须选择发起方式（决定违约金/赔偿口径），非提前退租不限制 */
export function assertEarlyTerminationReason(
  isEarly: boolean,
  terminationReason?: TerminationReason | null,
): void {
  if (isEarly && !terminationReason) {
    throw new BadRequestException('提前退租请选择退租发起方式');
  }
}

/** 所有租客退租入口先锁定同一租约，串行处理登记、取消和结算。 */
export async function lockEffectiveLease(
  leaseId: string,
  manager: EntityManager,
) {
  const locked = await manager.getRepository(Lease).findOne({
    where: { id: leaseId },
    select: { id: true },
    lock: { mode: 'pessimistic_write' },
  });
  if (!locked) throw new NotFoundException('租约不存在');
  const lease = await manager
    .getRepository(Lease)
    .findOneByOrFail({ id: leaseId });
  if (!canSettleLease(lease))
    throw new BadRequestException('租约当前状态无法办理退租');
  return lease;
}

export function resolveTerminationDate(lease: Lease, value?: string) {
  const date = startOfDay(value ?? businessDateStart());
  if (date.isBefore(startOfDay(lease.startDate), 'day'))
    throw new BadRequestException('退租日不能早于起租日');
  return date.toDate();
}

@Injectable()
export class LeaseCheckoutPlansService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leaseLifecycle: LeaseLifecycleService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly audit: AuditService,
  ) {}
  async cancellations(id: string) {
    if (!(await this.dataSource.getRepository(Lease).existsBy({ id })))
      throw new NotFoundException('租约不存在');
    return this.audit.cancelledCheckouts(id);
  }
  /** 登记退租意向并标记房间待退房，在行锁内防止重复登记。 */
  async scheduleCheckout(leaseId: string, plan: LeaseCheckoutPlanDto) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await lockEffectiveLease(leaseId, manager);
      if (lease.plannedTransferDate)
        throw new BadRequestException('已登记换房，请先取消换房计划');
      if (lease.checkoutPlan)
        throw new BadRequestException('已登记退租，请先取消原退租计划');
      const terminateDate = resolveTerminationDate(lease, plan.terminateDate);
      assertEarlyTerminationReason(
        isEarlyTermination(
          terminationLiabilityEndDate(lease, terminateDate),
          terminateDate,
        ),
        plan.terminationReason,
      );
      await this.leaseLifecycle.setCheckoutPlan(manager, leaseId, plan);
      await this.roomLifecycle.setCheckoutPlanned(
        manager,
        lease.roomId,
        lease.startDate,
        true,
      );
      return plan;
    });
  }

  /** 取消退租只移除意向，已结算的租约不可取消。 */
  async cancelCheckout(leaseId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const lease = await lockEffectiveLease(leaseId, manager);
      if (lease.checkoutPlan)
        await this.audit.record(
          {
            action: 'lease.checkout.cancel',
            targetId: lease.id,
            targetType: 'lease',
            details: { terminateDate: lease.checkoutPlan.terminateDate },
          },
          manager,
        );
      await this.cancelLocked(manager, lease);
    });
  }
  /** 合同变更已持有租约锁，预约和房间标记须在同一事务内撤销。 */
  async cancelLocked(manager: EntityManager, lease: Lease) {
    if (lease.checkoutPlan) {
      await this.leaseLifecycle.setCheckoutPlan(manager, lease.id, null);
      await this.roomLifecycle.setCheckoutPlanned(
        manager,
        lease.roomId,
        lease.startDate,
        false,
      );
    }
  }
}
