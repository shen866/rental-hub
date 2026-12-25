import { subMoney } from '../../../common/utils/money.util';
import { AuditService } from '../../audit';
import {
  MetersService,
  pendingMoveIn,
  onlyInitialReadings,
} from '../../apartments';
import { onlyUnfundedRoomDeposits } from '../../deposit-accounts';
import {
  EditLeaseDto,
  ChangeLeaseTermDto,
  ChangeLeaseDepositDto,
  LeaseAmendmentDto,
  UpdateLeaseAmendmentDto,
  LeasesService,
  LeaseCheckoutPlansService,
} from '../../leases';
import {
  lastContractCycle,
  hasIssuedCycleSince,
  hasRentBeyond,
  hasInitialBill,
  issuedDepositBill,
  hasPaymentOrService,
  onlyUnpaidInitialBills,
  lockContractBills,
  BillingEngineService,
  ContractDepositBillsService,
} from '../../bills';
import {
  nextLeaseBillingDate,
  nextRentAmendmentDate,
} from '../../leases/entities/rental-month';
import {
  contractEndBeforeChanges,
  correctPendingRentChange,
  projectRentChangeSchedule,
  requirePendingRentChange,
} from '../pending-rent-changes';
import { RentChangeRevisionDto } from '../../../shared/rent-change.dto';
import {
  businessToday,
  dateKeyOf,
  startOfDay,
} from '../../../common/utils/date.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import {
  LeaseStatus,
  RentCycle,
  leaseDepositOn,
  leaseRentOn,
  Lease,
  rentChangesForVersion,
  type LeaseRentChangeRecord,
} from '../../leases/entities/lease.entity';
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
      const lease = await this.leases.lockForAmendment(manager, id);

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
      const lastIssued = await lastContractCycle(manager, id);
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
      const lease = await this.leases.lockForAmendment(manager, id);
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
      const lease = await this.leases.lockForAmendment(manager, id);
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
    if (!(await pendingMoveIn(manager, lease.roomId))) return false;
    if (
      (await hasPaymentOrService(manager, leaseId)) ||
      (await this.leases.hasAmendments(manager, leaseId))
    )
      return false;
    if (!(await onlyUnfundedRoomDeposits(manager, leaseId))) return false;
    if (!(await onlyUnpaidInitialBills(manager, leaseId))) return false;
    return onlyInitialReadings(manager, leaseId, lease.startDate);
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
      const lease = await this.leases.lockForAmendment(manager, id);
      this.checkRevision(lease, input.revision);
      await lockContractBills(manager, id);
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
      const lease = await this.leases.lockForAmendment(manager, id);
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
      const lease = await this.leases.lockForAmendment(manager, id);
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
        !(await hasInitialBill(manager, id))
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
      const bill = issued ? await issuedDepositBill(manager, issued) : null;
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
    if (end && (await hasRentBeyond(manager, id, startOfDay(end).toDate())))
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
      await this.leases.validateAmendmentFees(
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
    const issued = await hasIssuedCycleSince(
      manager,
      lease.id,
      startOfDay(change.effectiveDate).toDate(),
    );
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
}
