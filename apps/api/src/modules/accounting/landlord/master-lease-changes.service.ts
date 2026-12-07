import {
  Expense,
  ExpenseBillKind,
  ExpenseSource,
} from '../../expenses/entities/expense.entity';
import {
  contractEndBeforeChanges,
  correctPendingRentChange,
  projectRentChangeSchedule,
  requirePendingRentChange,
} from '../pending-rent-changes';
import { CYCLE_MONTHS } from '../../../shared/rent-cycle';
import { roundMoney, subMoney } from '../../../common/utils/money.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import {
  businessToday,
  dateKeyOf,
  startOfDay,
} from '../../../common/utils/date.util';
import { RentChangeRevisionDto } from '../../../shared/rent-change.dto';
import { ExpenseEngineService } from '../../expenses';
import {
  MasterLeaseAmendmentDto,
  UpdateMasterLeaseAmendmentDto,
  MasterLeasesService,
} from '../../master-leases';
import {
  MasterLease,
  activeMasterRentChanges,
  correctedMasterRentPeriods,
  MasterLeaseStatus,
  type MasterLeaseRentChangeRecord,
} from '../../master-leases/entities/master-lease.entity';
import {
  MasterLeaseCorrectionDto,
  MasterLeaseCorrectionPreviewDto,
} from './master-lease-correction.dto';

@Injectable()
export class MasterLeaseChangesService {
  constructor(
    private readonly db: DataSource,
    private readonly contracts: MasterLeasesService,
    private readonly expenses: ExpenseEngineService,
  ) {}

  /** 将协商条款登记至下一个尚未出账的完整账期。 */
  amend(
    id: string,
    input: MasterLeaseAmendmentDto,
    operatorId: string,
    previewOnly = false,
  ) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lock(manager, id);
      this.assertAmendable(lease);
      const requestedDate = input.effectiveDate;
      if (requestedDate < businessToday())
        throw new BadRequestException('约定变更日不能早于今天');
      const lastIssued = await this.latestIssuedRentDate(manager, lease);
      const earliest =
        lastIssued >= requestedDate
          ? dateKeyOf(startOfDay(lastIssued).add(1, 'day').toDate())
          : requestedDate;
      const effectiveDate = this.expenses.nextRentAmendmentDate(
        lease,
        earliest,
      );
      const terms = this.amendmentTerms(input);
      const { endDate } = terms;
      if (
        effectiveDate < dateKeyOf(lease.startDate) ||
        effectiveDate > (endDate ?? dateKeyOf(lease.endDate))
      )
        throw new BadRequestException('变更日须在拿房合同期限内');
      if (
        activeMasterRentChanges(lease).some(
          (change) =>
            change.effectiveDate === effectiveDate ||
            change.requestedDate === requestedDate,
        )
      )
        throw new ConflictException('该日期已有协商变更');
      const change = {
        id: randomUUID(),
        effectiveDate,
        requestedDate,
        ...terms,
        operatorId,
      };
      const projection = await this.projectAmendment(manager, lease, change);
      if (previewOnly) return { effectiveDate };
      if (
        input.expectedEffectiveDate &&
        input.expectedEffectiveDate !== effectiveDate
      )
        throw new ConflictException('生效账期已变动，请重新确认');
      await this.contracts.saveRentTerms(manager, lease, {
        rentChanges: projection.changes,
        endDate: startOfDay(projection.endDate).toDate(),
      });
      return { effectiveDate };
    });
  }

  /** 更正原变更记录，保留原定生效账期。 */
  correctAmendment(
    id: string,
    amendmentId: string,
    input: UpdateMasterLeaseAmendmentDto,
    operatorId: string,
  ) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lock(manager, id);
      const change = await this.pendingAmendment(
        manager,
        lease,
        amendmentId,
        input.revision,
      );
      const terms = this.amendmentTerms(input);
      const corrected = correctPendingRentChange(change, terms, operatorId);
      await this.savePendingAmendment(manager, lease, corrected);
    });
  }

  /** 撤销后还原后续应付和到期日所用的合同条款。 */
  cancelAmendment(
    id: string,
    amendmentId: string,
    input: RentChangeRevisionDto,
    operatorId: string,
  ) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lock(manager, id);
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

  /** 录入更正保留原录入值，并在同一事务中处理租金应付。 */
  correct(id: string, input: MasterLeaseCorrectionDto, operatorId: string) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lock(manager, id);
      const {
        after,
        changedEscalations,
        changedRentStart,
        plan,
        depositPlan,
        timeline,
        previousEnd,
        preview,
      } = await this.prepareCorrection(manager, lease, input);
      const {
        rentAmount,
        paymentDay,
        rentCycle,
        depositAmount,
        rentStartDate,
      } = after;
      const startDate = dateKeyOf(after.startDate);
      const endDate = dateKeyOf(after.endDate);
      const escalations = input.escalations;
      if (
        (input.previewToken !== undefined ||
          (changedRentStart && plan && plan.rows.length > 0)) &&
        input.previewToken !== preview.token
      )
        throw new ConflictException('账期或应付已变动，请重新预览后确认');
      const reason = input.reason.trim();
      const rentPeriods =
        plan &&
        (await this.expenses.applyRentReconciliation(manager, plan, reason));
      if (depositPlan)
        await this.expenses.applyContractDeposit(
          manager,
          lease,
          depositPlan,
          reason,
        );
      await this.contracts.saveRentTerms(manager, lease, {
        rentAmount,
        rentCycle,
        depositAmount,
        startDate: startOfDay(startDate).toDate(),
        endDate: startOfDay(timeline?.endDate ?? lease.endDate).toDate(),
        rentChanges: timeline?.changes,
        rentStartDate,
        paymentDay,
        escalations: changedEscalations ? escalations : undefined,
        nextBillingDate:
          plan && (plan.rows.length || lease.nextBillingDate)
            ? plan.cursor
            : undefined,
        rentCorrections: [
          ...(lease.rentCorrections ?? []),
          {
            before: lease.rentAmount,
            after: rentAmount,
            rentPeriods,
            previousPaymentDay: lease.paymentDay,
            previousDepositAmount: lease.depositAmount,
            depositAmount,
            previousRentCycle: lease.rentCycle,
            rentCycle,
            previousStartDate: dateKeyOf(lease.startDate),
            startDate,
            previousEndDate: previousEnd,
            endDate,
            ...(changedRentStart
              ? {
                  previousRentStartDate: dateKeyOf(
                    this.expenses.resolveRentStart(lease),
                  ),
                  rentStartDate: dateKeyOf(rentStartDate),
                }
              : {}),
            ...(changedEscalations
              ? { previousEscalations: lease.escalations, escalations }
              : {}),
            paymentDay,
            reason,
            operatorId,
            createdAt: new Date().toISOString(),
          },
        ],
      });
    });
  }

  private depositCorrection(
    manager: EntityManager,
    lease: MasterLease,
    depositAmount: number,
  ) {
    if (
      depositAmount !== lease.depositAmount &&
      !activeMasterRentChanges(lease).some(
        (change) =>
          change.depositAmount !== undefined &&
          (change.effectiveDate <= businessToday() ||
            (lease.nextBillingDate &&
              change.effectiveDate < dateKeyOf(lease.nextBillingDate))),
      )
    )
      return this.expenses.planContractDeposit(manager, lease, depositAmount);
  }

  /** 同一事务视图下预览重划结果，账单或收付变化后需要重新确认。 */
  previewCorrection(id: string, input: MasterLeaseCorrectionDto) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lock(manager, id);
      const { preview } = await this.prepareCorrection(manager, lease, input);
      return preview;
    });
  }

  /** 预览和实际更正共用条款校验与付款周期换算。 */
  private async prepareCorrection(
    manager: EntityManager,
    lease: MasterLease,
    input: MasterLeaseCorrectionDto,
  ) {
    if (lease.updatedAt.toISOString() !== input.revision)
      throw new ConflictException('合同已有变动，请刷新后再更正');
    if (input.endDate === null)
      throw new BadRequestException('拿房合同须约定结束日');
    const { paymentDay } = input;
    const rentCycle = input.rentCycle ?? lease.rentCycle;
    const depositAmount = input.depositAmount ?? lease.depositAmount;
    const startDate = input.startDate ?? dateKeyOf(lease.startDate);
    const active = activeMasterRentChanges(lease);
    const previousEnd =
      contractEndBeforeChanges(active, dateKeyOf(lease.endDate)) ??
      dateKeyOf(lease.endDate);
    const endDate = input.endDate ?? previousEnd;
    const timeline =
      endDate !== previousEnd
        ? projectRentChangeSchedule(lease.rentChanges ?? [], active, endDate)
        : undefined;
    const changedDates =
      startDate !== dateKeyOf(lease.startDate) || endDate !== previousEnd;
    const rentAmount =
      input.rentAmount === lease.rentAmount && rentCycle !== lease.rentCycle
        ? roundMoney(
            (lease.rentAmount * CYCLE_MONTHS[rentCycle]) /
              CYCLE_MONTHS[lease.rentCycle],
          )
        : input.rentAmount;
    const previousRentStart = dateKeyOf(this.expenses.resolveRentStart(lease));
    const correctedRentStart =
      input.rentStartDate ??
      (previousRentStart === dateKeyOf(lease.startDate)
        ? startDate
        : previousRentStart);
    const rentStartDate = startOfDay(correctedRentStart).toDate();
    const changedRentStart = previousRentStart !== correctedRentStart;
    if (correctedRentStart < startDate || correctedRentStart > endDate)
      throw new BadRequestException('租期必须覆盖起收租日期');
    if (changedDates) {
      await this.contracts.validateContractDates(
        manager,
        lease,
        startDate,
        endDate,
      );
    }
    const escalations = input.escalations ?? undefined;
    const changedEscalations =
      escalations !== undefined &&
      JSON.stringify(
        escalations.map(({ startCycle, type, value }) => [
          startCycle,
          type,
          value,
        ]),
      ) !==
        JSON.stringify(
          lease.escalations.map(({ startCycle, type, value }) => [
            startCycle,
            type,
            value,
          ]),
        );
    const rentChanged =
      rentAmount !== lease.rentAmount ||
      paymentDay !== lease.paymentDay ||
      rentCycle !== lease.rentCycle ||
      changedDates ||
      changedRentStart ||
      changedEscalations;
    if (!rentChanged && depositAmount === lease.depositAmount)
      throw new BadRequestException('请先修改合同内容');

    const after = {
      ...lease,
      rentAmount,
      paymentDay,
      rentCycle,
      depositAmount,
      rentStartDate,
      startDate: startOfDay(startDate).toDate(),
      endDate: startOfDay(endDate).toDate(),
      escalations: escalations ?? lease.escalations,
    };
    if (changedRentStart || changedDates || rentCycle !== lease.rentCycle)
      this.validatePendingSchedule(
        changedRentStart
          ? {
              ...after,
              nextBillingDate: this.expenses.resolveBillingOrigin(after),
            }
          : after,
        timeline?.changes ?? active,
        timeline?.endDate ?? dateKeyOf(lease.endDate),
        changedRentStart
          ? dateKeyOf(this.expenses.resolveBillingOrigin(lease))
          : lease.nextBillingDate &&
              dateKeyOf(lease.nextBillingDate) > businessToday()
            ? dateKeyOf(lease.nextBillingDate)
            : businessToday(),
      );
    const plan = rentChanged
      ? await this.expenses.planRentReconciliation(
          manager,
          { ...lease, endDate: startOfDay(previousEnd).toDate() },
          after,
        )
      : undefined;
    const depositPlan = await this.depositCorrection(
      manager,
      lease,
      depositAmount,
    );
    return {
      after,
      plan,
      depositPlan,
      preview: this.correctionPreview(
        input,
        plan,
        depositPlan,
        after,
        timeline?.endDate ?? dateKeyOf(lease.endDate),
      ),
      timeline,
      previousEnd,
      changedEscalations,
      changedRentStart,
    };
  }

  /** 把确认绑定到合同版本、输入和已锁定的应付状态。 */
  private correctionPreview(
    input: MasterLeaseCorrectionDto,
    plan:
      | Awaited<ReturnType<ExpenseEngineService['planRentReconciliation']>>
      | undefined,
    deposit: Awaited<ReturnType<ExpenseEngineService['planContractDeposit']>>,
    after: MasterLease,
    projectedEnd: string,
  ): MasterLeaseCorrectionPreviewDto {
    const { previewToken: _previewToken, ...terms } = input;
    const periods = (plan?.rows ?? [])
      .filter(({ previous, proposed }) =>
        !previous || !proposed
          ? Boolean(previous || proposed)
          : previous.amount !== proposed.amount ||
            dateKeyOf(previous.start) !== dateKeyOf(proposed.start) ||
            dateKeyOf(previous.end) !== dateKeyOf(proposed.end) ||
            dateKeyOf(previous.dueDate) !== dateKeyOf(proposed.dueDate),
      )
      .map(({ original, previous, proposed }) => ({
        expenseId: original.id,
        previousStart: previous && dateKeyOf(previous.start),
        previousEnd: previous && dateKeyOf(previous.end),
        previousAmount: previous?.amount ?? 0,
        proposedStart: proposed && dateKeyOf(proposed.start),
        proposedEnd: proposed && dateKeyOf(proposed.end),
        proposedAmount: proposed?.amount ?? 0,
        difference: subMoney(proposed?.amount ?? 0, previous?.amount ?? 0),
      }));
    const sortedTerms = Object.entries(terms).sort(([left], [right]) =>
      left.localeCompare(right),
    );
    const token = createHash('sha256')
      .update(
        JSON.stringify([
          sortedTerms,
          plan?.invoiceRevisions,
          plan?.cursor,
          deposit?.original?.updatedAt,
          deposit?.delta,
          deposit?.paid,
          periods,
        ]),
      )
      .digest('hex');
    const cursor =
      plan?.cursor ??
      after.nextBillingDate ??
      this.expenses.resolveBillingOrigin(after);
    return {
      token,
      periods,
      nextBillingDate:
        after.terminatedAt || dateKeyOf(cursor) > projectedEnd
          ? undefined
          : dateKeyOf(cursor),
      depositDifference: deposit?.delta ?? 0,
    };
  }

  private amendmentTerms(
    input: Omit<MasterLeaseAmendmentDto, 'effectiveDate'>,
  ) {
    const rentAmount = input.rentAmount ?? undefined;
    const paymentDay = input.paymentDay ?? undefined;
    const depositAmount = input.depositAmount ?? undefined;
    const rentCycle = input.rentCycle ?? undefined;
    const endDate = input.endDate;
    const rentStartDate = input.rentStartDate ?? undefined;
    const escalations = input.escalations ?? undefined;
    if (endDate === null) throw new BadRequestException('拿房合同须约定结束日');
    if (
      [
        rentAmount,
        paymentDay,
        depositAmount,
        rentCycle,
        endDate,
        rentStartDate,
        escalations,
      ].every((value) => value === undefined)
    )
      throw new BadRequestException('请填写至少一项协商条款');
    return {
      rentAmount,
      paymentDay,
      depositAmount,
      rentCycle,
      endDate,
      rentStartDate,
      escalations,
      reason: input.reason.trim(),
    };
  }

  /** 游标可能为作废重出而回退，再检查已经发出的租金单据。 */
  private async pendingAmendment(
    manager: EntityManager,
    lease: MasterLease,
    id: string,
    revision: number,
  ) {
    this.assertAmendable(lease);
    const change = requirePendingRentChange(
      lease.rentChanges ?? [],
      id,
      revision,
      lease.nextBillingDate,
    );
    if (
      (await this.latestIssuedRentDate(manager, lease)) >= change.effectiveDate
    )
      throw new ConflictException('变更账期已经出账');
    return change;
  }

  /** 游标回退也保留已出账边界，起收租日更正后的原单按新归期识别。 */
  private async latestIssuedRentDate(
    manager: EntityManager,
    lease: MasterLease,
  ) {
    const expenses = await manager.getRepository(Expense).find({
      withDeleted: true,
      select: { id: true, periodStart: true },
      where: [ExpenseBillKind.RENT, IsNull()].map((billKind) => ({
        masterLeaseId: lease.id,
        source: ExpenseSource.CONTRACT,
        adjustsExpenseId: IsNull(),
        billKind,
      })),
    });
    const revised = new Map(
      correctedMasterRentPeriods(lease).map((period) => [
        period.expenseId,
        period,
      ]),
    );
    return expenses.reduce((latest, expense) => {
      const period = revised.get(expense.id);
      const start = period ? period.start : dateKeyOf(expense.periodStart);
      return start && start > latest ? start : latest;
    }, '');
  }

  /** 在合同锁内校验后续变更仍落在完整账期，并同步最终到期日。 */
  private async savePendingAmendment(
    manager: EntityManager,
    lease: MasterLease,
    change: MasterLeaseRentChangeRecord,
  ) {
    const { changes, endDate } = await this.projectAmendment(
      manager,
      lease,
      change,
    );
    await this.contracts.saveRentTerms(manager, lease, {
      rentChanges: changes,
      endDate: startOfDay(endDate).toDate(),
    });
  }

  /** 新增、修订和撤销都从同一原期限推算最终期限。 */
  private async projectAmendment(
    manager: EntityManager,
    lease: MasterLease,
    change: MasterLeaseRentChangeRecord,
  ) {
    const currentEnd = dateKeyOf(lease.endDate);
    const active = activeMasterRentChanges(lease);
    const { changes, endDate } = projectRentChangeSchedule(
      lease.rentChanges ?? [],
      active,
      contractEndBeforeChanges(
        active.filter((entry) => entry.effectiveDate > businessToday()),
        currentEnd,
      ),
      change,
    );
    this.validatePendingSchedule(
      lease,
      changes,
      endDate ?? dateKeyOf(lease.endDate),
      change.effectiveDate,
    );
    if (
      !change.cancelledAt &&
      change.endDate !== undefined &&
      change.endDate !== endDate &&
      change.endDate !== null
    )
      await this.contracts.validateContractDates(
        manager,
        lease,
        dateKeyOf(lease.startDate),
        change.endDate,
      );
    if (endDate && endDate !== currentEnd)
      await this.contracts.validateContractDates(
        manager,
        lease,
        dateKeyOf(lease.startDate),
        endDate,
      );
    return { changes, endDate: endDate ?? currentEnd };
  }

  /** 免租期只能作用于变更生效后，后续约定须仍落在新出账日。 */
  private validatePendingSchedule(
    lease: MasterLease,
    rentChanges: MasterLeaseRentChangeRecord[],
    endDate: string,
    from: string,
  ) {
    const updated = { ...lease, rentChanges };
    for (const entry of activeMasterRentChanges(updated)) {
      if (entry.effectiveDate < from) continue;
      if (entry.effectiveDate > endDate)
        throw new ConflictException(
          '调整后有协商变更超出合同期限，请先核对原约定',
        );
      if (
        entry.rentStartDate &&
        (entry.rentStartDate < entry.effectiveDate ||
          entry.rentStartDate > endDate)
      )
        throw new BadRequestException('起收租日须在变更生效日及合同到期日之间');
      if (
        this.expenses.nextRentAmendmentDate(updated, entry.effectiveDate) !==
        entry.effectiveDate
      )
        throw new ConflictException(
          '调整后有协商变更不在出账日，请先核对原约定',
        );
    }
  }

  private assertAmendable(lease: MasterLease) {
    if (
      lease.status !== MasterLeaseStatus.ACTIVE ||
      !lease.takenOverAt ||
      lease.terminatedAt
    )
      throw new BadRequestException(
        '仅已接管且履约中的拿房合同可以处理协商变更',
      );
  }

  private async lock(manager: EntityManager, id: string) {
    const lease = await manager.getRepository(MasterLease).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!lease) throw new NotFoundException('拿房合同不存在');
    if (lease.isTerminating)
      throw new ConflictException('合同正在清算，请在清算完成后办理');
    return lease;
  }
}
