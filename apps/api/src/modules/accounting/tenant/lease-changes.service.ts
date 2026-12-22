import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { subMoney } from '../../../common/utils/money.util';
import { AuditService } from '../../audit';
import { MetersService } from '../../apartments';
import { MeterReading } from '../../apartments/entities/meter-reading.entity';
import { Payment } from '../../bills/entities/payment.entity';
import { LeaseCharge } from '../../bills/entities/lease-charge.entity';
import { BillCategory } from '../../bills/entities/receivable.types';
import {
  Deposit,
  DepositType,
} from '../../deposit-accounts/entities/deposit.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import {
  EditLeaseDto,
  ChangeLeaseTermDto,
  ChangeLeaseDepositDto,
} from '../../leases';
import {
  BillingEngineService,
  ContractDepositBillsService,
  lockRoomMeters,
} from '../../bills';
import { BillStatus } from '../../bills/entities/bill.entity';
import { monthOf } from '../../../common/utils/date.util';
import { nextLeaseBillingDate } from '../../leases/entities/rental-month';
import { Bill, BillSource } from '../../bills/entities/bill.entity';
import {
  contractEndBeforeChanges,
  correctPendingRentChange,
  projectRentChangeSchedule,
  requirePendingRentChange,
} from '../pending-rent-changes';
import { RentChangeRevisionDto } from '../../../shared/rent-change.dto';
import { nextRentAmendmentDate } from '../../leases/entities/rental-month';
import {
  businessToday,
  dateKeyOf,
  startOfDay,
} from '../../../common/utils/date.util';
import { LeaseAmendmentDto, UpdateLeaseAmendmentDto } from '../../leases';
import { LeasesService, LeaseCheckoutPlansService } from '../../leases';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  DataSource,
  EntityManager,
  In,
  Not,
  MoreThan,
  MoreThanOrEqual,
} from 'typeorm';

import {
  LeaseStatus,
  RentCycle,
  leaseDepositOn,
  leaseRentOn,
  Lease,
  rentChangesForVersion,
  type LeaseRentChangeRecord,
} from '../../leases/entities/lease.entity';
import { LeaseAmendment } from '../../leases/entities/lease-amendment.entity';
import { isImportedLeaseManaged } from '../../leases/entities/import-handover';
import { FeeType } from '../../leases/entities/fee-type.entity';
import { isNetworkFee } from '../../leases/entities/network-fee';

@Injectable()
export class LeaseChangesService {
  constructor(
    private readonly db: DataSource,
    private readonly audit: AuditService,
    private readonly billing: BillingEngineService,
    private readonly deposits: ContractDepositBillsService,
    private readonly meters: MetersService,
    private readonly leases: LeasesService,
    private readonly plans: LeaseCheckoutPlansService,
  ) {}

  /** 将协商条款登记至下一个尚未出账的完整账期。 */
  amendRent(
    id: string,
    input: LeaseAmendmentDto,
    operatorId: string,
    previewOnly = false,
  ) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lockLease(manager, id);

      if (
        rentChangesForVersion(lease).some(
          (c) => c.effectiveDate > businessToday(),
        )
      )
        throw new ConflictException('已有待生效调整，请先修改或撤销');
      if (input.leaseRevision) this.checkRevision(lease, input.leaseRevision);
      if ((input.endDate || input.cancelCheckoutDate) && !input.leaseRevision)
        throw new BadRequestException('请重新核对租约版本');
      if (
        input.leaseRevision &&
        (lease.checkoutPlan?.terminateDate ?? undefined) !==
          input.cancelCheckoutDate
      )
        throw new ConflictException('退房预约已变化，请重新核对');
      const previous = lease.endDate ? dateKeyOf(lease.endDate) : null;
      const newEnd = input.endDate ?? previous;
      const term =
        newEnd !== previous
          ? await this.termChange(
              manager,
              Object.assign(
                new Lease(),
                lease,
                input.cancelCheckoutDate ? { checkoutPlan: null } : {},
              ),
              newEnd,
              lease.autoRenew,
              input.reason,
              operatorId,
            )
          : undefined;
      const onlyTerm =
        term &&
        [
          input.rentAmount,
          input.paymentDay,
          input.waterUnitPrice,
          input.powerUnitPrice,
          input.fees,
        ].every((v) => v == null);
      const requestedDate = input.effectiveDate;
      if (requestedDate < businessToday())
        throw new BadRequestException('约定变更日不能早于今天');
      const lastIssued = await manager.getRepository(Bill).findOne({
        select: { billingCycleStart: true },
        withDeleted: true,
        where: {
          leaseId: id,
          source: In([BillSource.INITIAL, BillSource.PERIODIC]),
        },
        order: { billingCycleStart: 'DESC' },
      });
      const earliest =
        lastIssued && dateKeyOf(lastIssued.billingCycleStart) >= requestedDate
          ? startOfDay(lastIssued.billingCycleStart)
              .add(1, 'day')
              .format('YYYY-MM-DD')
          : requestedDate;
      const effectiveDate = onlyTerm
        ? businessToday()
        : nextRentAmendmentDate(lease, earliest);
      const terms = onlyTerm
        ? { reason: input.reason.trim() }
        : await this.amendmentTerms(manager, lease, input);
      const endDate = newEnd;
      if (
        effectiveDate < dateKeyOf(lease.startDate) ||
        (endDate && effectiveDate > endDate)
      )
        throw new BadRequestException('变更日须在出租合同期限内');
      const change = {
        id: randomUUID(),
        effectiveDate,
        requestedDate,
        previousRentAmount: leaseRentOn(lease, businessToday()),
        recordedAt: new Date().toISOString(),
        ...terms,
        operatorId,
        termsVersionIds: [lease.termsVersionId ?? lease.id],
      };

      if (previewOnly) return { effectiveDate };
      if (
        input.expectedEffectiveDate &&
        input.expectedEffectiveDate !== effectiveDate
      )
        throw new ConflictException('生效账期已变动，请重新确认');
      if (input.cancelCheckoutDate)
        await this.plans.cancelLocked(manager, lease);
      if (term) lease.rentChanges = this.append(lease, term);
      await this.leases.saveRentChanges(
        manager,
        id,
        onlyTerm ? lease.rentChanges! : this.append(lease, change),
        term?.endDate,
        term?.autoRenew,
      );
      return { effectiveDate };
    });
  }

  /** 更正原变更记录，保留原定生效账期。 */
  correctAmendment(
    id: string,
    amendmentId: string,
    input: UpdateLeaseAmendmentDto,
    operatorId: string,
  ) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lockLease(manager, id);
      const change = await this.pendingAmendment(
        manager,
        lease,
        amendmentId,
        input.revision,
      );
      if (
        change.endDate !== undefined ||
        change.depositAmount !== undefined ||
        change.rentCycle !== undefined
      )
        throw new ConflictException('旧版组合约定请先撤销，再分项调整');
      const terms = await this.amendmentTerms(manager, lease, input, change);
      const corrected = correctPendingRentChange(change, terms, operatorId);
      await this.savePendingAmendment(manager, lease, corrected);
    });
  }

  /** 撤销后按仍有效的条款出账及判断到期。 */
  cancelAmendment(
    id: string,
    amendmentId: string,
    input: RentChangeRevisionDto,
    operatorId: string,
  ) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lockLease(manager, id);
      const change = await this.pendingAmendment(
        manager,
        lease,
        amendmentId,
        input.revision,
      );
      await this.savePendingAmendment(manager, lease, {
        ...change,
        revision: (change.revision ?? 0) + 1,
        cancelledAt: new Date().toISOString(),
        cancelledById: operatorId,
      });
    });
  }

  /** 换房前后双方均可查询关联合同，预留备注只在计划有效时展示。 */
  async transferDetails(lease: Lease) {
    const successor = lease.terminatedAt
      ? await this.db.getRepository(Lease).findOne({
          select: { id: true },
          where: { transferFromLeaseId: lease.id },
        })
      : null;
    const [plan] = lease.plannedTransferDate
      ? await this.db.manager.query<
          { note: string | null; water: number | null; power: number | null }[]
        >(
          'SELECT note, "initialWaterReading"::float8 AS water, "initialPowerReading"::float8 AS power FROM lease_transfer_plans WHERE "leaseId"=$1',
          [lease.id],
        )
      : [];
    return {
      transferSuccessorId: successor?.id,
      planNote: plan?.note ?? undefined,
      plannedWaterReading: plan?.water ?? undefined,
      plannedPowerReading: plan?.power ?? undefined,
    };
  }
  /** 仅允许未入住且没有资金、计量更正、后续出账或其他业务关联的普通新签合同。 */
  async canEdit(lease: Lease, manager = this.db.manager) {
    const leaseId = lease.id;
    if (
      !lease.endDate ||
      lease.rentCycle !== RentCycle.MONTHLY ||
      lease.status !== LeaseStatus.ACTIVE ||
      !lease.occupiesRoom ||
      lease.terminatedAt ||
      lease.legacyStage ||
      lease.importHandover ||
      lease.transferFromLeaseId ||
      lease.renewedFromLeaseId ||
      lease.managementHandoverId ||
      lease.termsVersionId ||
      lease.plannedTransferDate ||
      lease.checkoutPlan ||
      lease.rentChanges?.length ||
      dateKeyOf(lease.startDate) <= businessToday()
    )
      return false;
    const room = await manager.findOneBy(Room, { id: lease.roomId });
    if (room?.status !== RoomStatus.PENDING_MOVE_IN) return false;
    if (
      (await manager.exists(Payment, {
        where: { leaseId },
        withDeleted: true,
      })) ||
      (await manager.existsBy(LeaseCharge, { leaseId })) ||
      (await manager.existsBy(LeaseAmendment, { leaseId }))
    )
      return false;
    const deposits = await manager.find(Deposit, {
      where: { leaseId },
      relations: { transactions: true },
    });
    if (
      deposits.some(
        (d) =>
          d.type !== DepositType.ROOM || d.paidAmount || d.transactions?.length,
      )
    )
      return false;
    const bills = await manager.find(Bill, {
      where: { leaseId },
      withDeleted: true,
    });
    if (
      bills.some(
        (b) =>
          b.deletedAt ||
          b.source !== BillSource.INITIAL ||
          b.status !== BillStatus.UNPAID ||
          b.paidAmount ||
          b.adjustmentType,
      )
    )
      return false;
    const readings = await manager.find(MeterReading, {
      where: { leaseId },
      withDeleted: true,
    });
    return (
      readings.length === 2 &&
      readings.every(
        (r) =>
          !r.deletedAt &&
          !r.correctedAt &&
          !r.transition &&
          dateKeyOf(r.month) === dateKeyOf(monthOf(lease.startDate)),
      )
    );
  }

  /** 返回最近十二个可选择的完整账期。 */
  billingDates(lease: Lease) {
    const dates: string[] = [];
    let date = nextRentAmendmentDate(lease, businessToday());
    for (let n = 0; n < 12; n++) {
      if (lease.endDate && date > dateKeyOf(lease.endDate)) break;
      dates.push(date);
      date = nextLeaseBillingDate(lease, startOfDay(date).toDate()).format(
        'YYYY-MM-DD',
      );
    }
    return dates;
  }

  /** 先锁表计、租约和首期明细，再按最新履约事实复核编辑权限。 */
  edit(id: string, input: EditLeaseDto, operatorId: string) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lockLease(manager, id);
      this.checkRevision(lease, input.revision);
      await manager.find(Bill, {
        where: { leaseId: id },
        select: { id: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!(await this.canEdit(lease, manager)))
        throw new ConflictException('该租约已履约或存在关联业务，不能编辑');
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate) ||
        input.startDate <= businessToday()
      )
        throw new BadRequestException('编辑后起租日须晚于今天');
      await this.leases.validateContractDates(
        manager,
        lease,
        input.startDate,
        input.endDate,
      );
      await this.leases.editBeforeMoveIn(manager, lease, input);
      await this.meters.moveInitialReadings(
        manager,
        id,
        startOfDay(input.startDate).toDate(),
      );
      await this.billing.rebuildInitial(manager, id, input.depositAmount);
      await this.audit.record(
        {
          action: 'lease.edit_before_move_in',
          actorId: operatorId,
          targetType: 'lease',
          targetId: id,
          details: {
            revision: input.revision,
            previousStart: dateKeyOf(lease.startDate),
            startDate: input.startDate,
            previousRent: lease.rentAmount,
            rentAmount: input.rentAmount,
          },
        },
        manager,
      );
    });
  }

  /** 租期立即生效，禁止追溯修改已出账期间。 */
  changeTerm(id: string, input: ChangeLeaseTermDto, operatorId: string) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lockLease(manager, id);
      this.checkRevision(lease, input.revision);
      const end = input.endDate;
      const previous = lease.endDate ? dateKeyOf(lease.endDate) : null;
      if (end === previous && lease.autoRenew === input.autoRenew)
        throw new BadRequestException('租期及续住约定未变化');
      const change = await this.termChange(
        manager,
        lease,
        end,
        input.autoRenew,
        input.reason,
        operatorId,
      );
      await this.leases.saveRentChanges(
        manager,
        id,
        this.append(lease, change),
        end,
        change.autoRenew,
      );
    });
  }

  /** 约定金额与补差单一起写入，实际收退仍须确认。 */
  changeDeposit(id: string, input: ChangeLeaseDepositDto, operatorId: string) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lockLease(manager, id);
      this.checkRevision(lease, input.revision);
      if (
        rentChangesForVersion(lease).some(
          (c) =>
            c.depositAmount !== undefined && c.effectiveDate > businessToday(),
        )
      )
        throw new ConflictException('请先处理待生效的押金约定');
      if (
        dateKeyOf(lease.startDate) > businessToday() &&
        !(await manager.existsBy(Bill, {
          leaseId: id,
          source: BillSource.INITIAL,
        }))
      )
        throw new ConflictException('首期未出账，请使用编辑租约调整约定押金');
      const plan = await this.deposits.preview(
        manager,
        lease,
        input.depositAmount,
      );
      const previousDepositAmount = leaseDepositOn(lease, businessToday());
      if (previousDepositAmount === input.depositAmount)
        throw new BadRequestException('押金未变化');
      const change = {
        ...this.immediate(lease, input.reason, operatorId),
        previousDepositAmount,
        depositAmount: input.depositAmount,
      };
      const issued = await this.deposits.apply(manager, lease, plan, {
        id: change.id,
        userId: operatorId,
        reason: change.reason,
      });
      await this.leases.saveRentChanges(
        manager,
        id,
        this.append(lease, change),
      );
      const bill = issued
        ? await manager.findOneByOrFail(Bill, { id: issued })
        : null;
      return {
        statementId: bill?.statementId ?? undefined,
        remaining: bill ? subMoney(bill.totalAmount ?? 0, bill.paidAmount) : 0,
      };
    });
  }

  /** 单独改期和同时调租均不得截断已出账租金或越过拿房期限。 */
  private async termChange(
    manager: EntityManager,
    lease: Lease,
    end: string | null,
    autoRenew: boolean,
    reason: string,
    operatorId: string,
  ) {
    const id = lease.id;
    const changes = rentChangesForVersion(lease);
    if (
      changes.some(
        (c) =>
          c.effectiveDate > businessToday() &&
          (c.endDate !== undefined || (end && c.effectiveDate > end)),
      )
    )
      throw new ConflictException('请先处理待生效的合同变更');
    if (end && end <= businessToday())
      throw new BadRequestException('到期日须晚于今天，当天交房请办理退租');
    await this.leases.validateContractDates(
      manager,
      lease,
      dateKeyOf(lease.startDate),
      end,
    );
    if (
      end &&
      (await manager.existsBy(Bill, {
        leaseId: id,
        category: BillCategory.RENT,
        status: Not(BillStatus.VOID),
        periodEnd: MoreThan(startOfDay(end).toDate()),
      }))
    )
      throw new ConflictException('新租期不能截断已出账租金');
    return {
      ...this.immediate(lease, reason, operatorId),
      endDate: end,
      previousEndDate: lease.endDate ? dateKeyOf(lease.endDate) : null,
      autoRenew: end ? autoRenew : false,
    };
  }

  /** 立即生效的租期和押金不占用待生效的费用调整名额。 */
  private immediate(lease: Lease, reason: string, operatorId: string) {
    return {
      id: randomUUID(),
      effectiveDate: businessToday(),
      recordedAt: new Date().toISOString(),
      operatorId,
      reason: reason.trim(),
      termsVersionIds: [lease.termsVersionId ?? lease.id],
    };
  }
  private append(lease: Lease, change: LeaseRentChangeRecord) {
    return [...(lease.rentChanges ?? []), change].sort((a, b) =>
      a.effectiveDate.localeCompare(b.effectiveDate),
    );
  }
  private checkRevision(lease: Lease, revision: string) {
    if (lease.updatedAt.getTime() !== Date.parse(revision))
      throw new ConflictException('租约已变化，请刷新后重试');
  }

  /** 规范化同一套协商条款，修订仍可保留原记录里的历史费用名称。 */
  private async amendmentTerms(
    manager: EntityManager,
    lease: Lease,
    input: Omit<LeaseAmendmentDto, 'effectiveDate'>,
    previous?: LeaseRentChangeRecord,
  ) {
    const rentAmount = input.rentAmount ?? undefined;
    const paymentDay = input.paymentDay ?? undefined;
    const waterUnitPrice = input.waterUnitPrice ?? undefined;
    const powerUnitPrice = input.powerUnitPrice ?? undefined;

    const fees = input.fees?.map(({ name, amount }) => ({
      name: name.trim(),
      amount,
    }));
    if (
      [rentAmount, paymentDay, waterUnitPrice, powerUnitPrice, fees].every(
        (value) => value === undefined,
      )
    )
      throw new BadRequestException('请填写至少一项协商条款');
    if (fees)
      await this.validateFees(
        manager,
        [...(lease.fees ?? []), ...(previous?.fees ?? [])],
        fees,
      );
    return {
      rentAmount,
      paymentDay,
      waterUnitPrice,
      powerUnitPrice,
      fees,
      reason: input.reason.trim(),
    };
  }

  /** 已发出的周期费用即使作废也继续保留其出账事实。 */
  private async pendingAmendment(
    manager: EntityManager,
    lease: Lease,
    id: string,
    revision: number,
  ) {
    const version = lease.termsVersionId ?? lease.id;
    const history = (lease.rentChanges ?? []).filter((change) =>
      change.termsVersionIds?.includes(version),
    );
    const change = requirePendingRentChange(
      history,
      id,
      revision,
      lease.nextBillingDate,
    );
    const issued = await manager.getRepository(Bill).exists({
      withDeleted: true,
      where: {
        leaseId: lease.id,
        source: In([BillSource.INITIAL, BillSource.PERIODIC]),
        billingCycleStart: MoreThanOrEqual(
          startOfDay(change.effectiveDate).toDate(),
        ),
      },
    });
    if (issued) throw new ConflictException('变更账期已经出账');
    return change;
  }

  /** 常规费用调整仅替换指定记录。存量组合协议撤销时还原既有期限。 */
  private async savePendingAmendment(
    manager: EntityManager,
    lease: Lease,
    change: LeaseRentChangeRecord,
  ) {
    const history = lease.rentChanges ?? [];
    if (change.endDate === undefined) {
      await this.leases.saveRentChanges(
        manager,
        lease.id,
        history.map((c) => (c.id === change.id ? change : c)),
      );
      return;
    }
    const active = rentChangesForVersion(lease);
    const base = contractEndBeforeChanges(
      active.filter((c) => c.effectiveDate > businessToday()),
      lease.endDate ? dateKeyOf(lease.endDate) : null,
    );
    const { changes, endDate } = projectRentChangeSchedule(
      history,
      active,
      base,
      change,
    );
    await this.leases.validateContractDates(
      manager,
      lease,
      dateKeyOf(lease.startDate),
      endDate,
    );
    await this.leases.saveRentChanges(manager, lease.id, changes, endDate);
  }
  /** 核对合同约定费用名称与金额，兼容已有的历史附加费名称。 */
  private async validateFees(
    manager: EntityManager,
    before: { name: string }[],
    after: { name: string; amount: number }[],
  ) {
    const allowed = new Set(
      [
        ...before,
        ...(await manager.getRepository(FeeType).findBy({ enabled: true })),
      ].map((f) => f.name),
    );
    if (
      new Set(after.map((f) => f.name.toLowerCase())).size !== after.length ||
      after.some(
        (f) =>
          !allowed.has(f.name) ||
          isNetworkFee(f.name) ||
          f.amount > 99999999.99,
      )
    )
      throw new BadRequestException('请核对附加费类型、重复名称和金额');
  }

  /** 先锁表计再锁租约，防止与抄表和收款并发覆盖。 */
  private async lockLease(manager: EntityManager, id: string) {
    const repo = manager.getRepository(Lease);
    const first = await repo.findOneBy({ id });
    if (!first) throw new NotFoundException('租约不存在');
    await manager.findOneOrFail(MasterLease, {
      where: { id: first.masterLeaseId },
      select: { id: true },
      lock: { mode: 'pessimistic_read' },
    });
    await lockRoomMeters(manager, first.roomId);
    await repo.findOneOrFail({
      where: { id },
      select: { id: true },
      lock: { mode: 'pessimistic_write' },
    });
    const lease = await repo.findOneOrFail({
      where: { id },
      relations: { fees: true },
    });
    if (
      !isImportedLeaseManaged(lease.importHandover) ||
      lease.legacyStage ||
      !lease.occupiesRoom ||
      lease.status !== LeaseStatus.ACTIVE ||
      lease.terminatedAt ||
      (lease.endDate && dateKeyOf(lease.endDate) < businessToday())
    )
      throw new BadRequestException('当前租约不能变更');
    return lease;
  }
}
