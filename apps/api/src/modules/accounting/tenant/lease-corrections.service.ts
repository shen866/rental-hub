import { Bill, BillSource } from '../../bills/entities/bill.entity';
import {
  contractEndBeforeChanges,
  correctPendingRentChange,
  projectRentChangeSchedule,
  requirePendingRentChange,
} from '../pending-rent-changes';
import { RentChangeRevisionDto } from '../../../shared/rent-change.dto';
import { CYCLE_MONTHS } from '../../../shared/rent-cycle';
import { roundMoney } from '../../../common/utils/money.util';
import { nextRentAmendmentDate } from '../../leases/entities/rental-month';
import {
  businessToday,
  dateKeyOf,
  startOfDay,
} from '../../../common/utils/date.util';
import { LeaseAmendmentDto, UpdateLeaseAmendmentDto } from '../../leases';
import { LeasesService } from '../../leases';
import {
  recordLeaseCorrection,
  ConfirmLeaseCorrectionDto,
  CorrectableTermsDto,
  LeaseCorrectionVersionDto,
  PreviewLeaseCorrectionDto,
} from '../../leases';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource, EntityManager, In, MoreThanOrEqual } from 'typeorm';
import { ContractChargeCorrectionsService } from '../../bills';
import {
  LeaseStatus,
  Lease,
  rentChangesForVersion,
  LegacyLeaseStage,
  type LeaseRentChangeRecord,
} from '../../leases/entities/lease.entity';
import { LeaseAmendment } from '../../leases/entities/lease-amendment.entity';
import { isImportedLeaseManaged } from '../../leases/entities/import-handover';
import { FeeType } from '../../leases/entities/fee-type.entity';
import { isNetworkFee } from '../../leases/entities/network-fee';

const hash = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** 去掉实体元数据并稳定费用顺序，使同一组条款可用于版本校验和请求重放。 */
function termsOf(
  input: Omit<CorrectableTermsDto, 'note' | 'startDate' | 'endDate'> & {
    note?: string | null;
    startDate?: string | Date;
    endDate?: string | Date | null;
  },
): CorrectableTermsDto {
  return {
    rentAmount: input.rentAmount,
    waterUnitPrice: input.waterUnitPrice,
    powerUnitPrice: input.powerUnitPrice,
    fees: input.fees
      .map(({ name, amount }) => ({ name: name.trim(), amount }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    paymentDay: input.paymentDay,
    rentCycle: input.rentCycle,
    depositAmount: input.depositAmount,
    startDate: input.startDate && dateKeyOf(input.startDate),
    endDate: input.endDate == null ? input.endDate : dateKeyOf(input.endDate),
    note: input.note?.trim() ?? '',
  };
}

@Injectable()
export class LeaseCorrectionsService {
  constructor(
    private readonly db: DataSource,
    private readonly charges: ContractChargeCorrectionsService,
    private readonly leases: LeasesService,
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
      this.assertAmendable(lease);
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
      const effectiveDate = nextRentAmendmentDate(lease, earliest);
      const terms = await this.amendmentTerms(manager, lease, input);
      const { endDate } = terms;
      if (
        effectiveDate < dateKeyOf(lease.startDate) ||
        (endDate === undefined
          ? lease.endDate && effectiveDate > dateKeyOf(lease.endDate)
          : endDate && effectiveDate > endDate)
      )
        throw new BadRequestException('变更日须在出租合同期限内');
      if (
        rentChangesForVersion(lease).some(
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
        termsVersionIds: [lease.termsVersionId ?? lease.id],
      };
      const projection = await this.projectAmendment(manager, lease, change);
      if (previewOnly) return { effectiveDate };
      if (
        input.expectedEffectiveDate &&
        input.expectedEffectiveDate !== effectiveDate
      )
        throw new ConflictException('生效账期已变动，请重新确认');
      await this.leases.saveRentChanges(
        manager,
        id,
        projection.changes,
        projection.endDate,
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

  /** 只读加载原约及后续续约版本，返回一致的字段和修订标识。 */
  async versions(id: string) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const lease = await this.loadLease(manager, id);
      return this.readVersions(manager, lease);
    });
  }

  preview(id: string, input: PreviewLeaseCorrectionDto, canAdjust: boolean) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lockLease(manager, id);
      const { preview } = await this.prepare(manager, lease, input, canAdjust);
      return preview;
    });
  }

  /** 同一租约串行处理收款、出账和更正。先处理重放，再核对实时预览并一次提交。 */
  confirm(
    id: string,
    input: ConfirmLeaseCorrectionDto,
    operatorId: string,
    canAdjust: boolean,
  ) {
    return this.db.transaction(async (manager) => {
      const locked = await this.lockLease(manager, id, true);
      const history = manager.getRepository(LeaseAmendment);
      const requestHash = hash([
        id,
        operatorId,
        input.versionId,
        input.previewToken,
        input.revision,
        input.reason.trim(),
        termsOf(input),
      ]);
      const prior = await history.findOneBy({ id: input.requestId });
      if (prior) {
        if (prior.correction?.requestHash !== requestHash)
          throw new ConflictException('同一请求编号已用于其他更正');
        return { id: prior.id };
      }
      this.assertEditable(locked);
      const { before, after, plan, preview, timeline } = await this.prepare(
        manager,
        locked,
        input,
        canAdjust,
      );
      if (preview.token !== input.previewToken)
        throw new ConflictException('条款或账务已变化，请重新查看影响');
      const reason = input.reason.trim();
      await recordLeaseCorrection(
        manager,
        locked,
        input,
        before,
        after,
        operatorId,
        requestHash,
        preview.lines.length > 0,
        before.startDate !== after.startDate && plan?.hasIssuedRent
          ? (locked.billingAnchorDate ?? locked.startDate)
          : undefined,
        plan?.reopenDate,
        timeline,
      );
      if (after.startDate && before.startDate !== after.startDate)
        await this.leases.syncCorrectedMoveIn(manager, locked, after.startDate);
      if (plan)
        await this.charges.apply(manager, locked, plan, {
          id: input.requestId,
          userId: operatorId,
          reason,
        });
      return { id: input.requestId };
    });
  }

  /** 每次续约形成一个条款版本。历史版本的更正只影响该版本已生成的明细。 */
  private async readVersions(
    manager: EntityManager,
    lease: Lease,
  ): Promise<LeaseCorrectionVersionDto[]> {
    const history = await manager.getRepository(LeaseAmendment).find({
      where: { leaseId: lease.id },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const renewals = history.filter((row) => !row.correction);
    return [lease.id, ...renewals.map((row) => row.id)]
      .map((versionId, index) => {
        const next = renewals[index];
        const correction = history.findLast(
          (row) => row.correction?.versionId === versionId,
        );
        const previous = next && (correction?.after ?? next.before);
        const terms = termsOf(
          previous ? (previous as unknown as CorrectableTermsDto) : lease,
        );
        if (!next)
          terms.endDate = contractEndBeforeChanges(
            rentChangesForVersion(lease),
            terms.endDate ?? null,
          );
        return {
          ...terms,
          versionId,
          title: index ? `第 ${index} 次续约` : '原始签约',
          revision: hash([
            lease.termsVersionId,
            versionId,
            terms,
            correction?.id,
            rentChangesForVersion(lease, versionId),
          ]),
        };
      })
      .reverse();
  }

  /** 金额、实收及账单版本都参与确认凭据，预览和提交共用同一套计算。 */
  private async prepare(
    manager: EntityManager,
    lease: Lease,
    input: PreviewLeaseCorrectionDto,
    canAdjust: boolean,
  ) {
    const version = (await this.readVersions(manager, lease)).find(
      (v) => v.versionId === input.versionId,
    );
    if (!version || version.revision !== input.revision)
      throw new ConflictException('合同条款已变化，请重新打开更正');
    const before = termsOf(version);
    const after = termsOf({
      ...input,
      paymentDay: input.paymentDay ?? before.paymentDay,
      rentCycle: input.rentCycle ?? before.rentCycle,
      depositAmount: input.depositAmount ?? before.depositAmount,
      startDate: input.startDate ?? before.startDate,
      endDate: input.endDate === undefined ? before.endDate : input.endDate,
    });
    if (
      before.rentCycle &&
      after.rentCycle &&
      before.rentCycle !== after.rentCycle &&
      before.rentAmount === after.rentAmount
    )
      after.rentAmount = roundMoney(
        (before.rentAmount * CYCLE_MONTHS[after.rentCycle]) /
          CYCLE_MONTHS[before.rentCycle],
      );
    const currentVersion =
      version.versionId === (lease.termsVersionId ?? lease.id);
    const timeline =
      currentVersion && before.endDate !== after.endDate
        ? projectRentChangeSchedule(
            lease.rentChanges ?? [],
            rentChangesForVersion(lease),
            after.endDate ?? null,
          )
        : undefined;
    const finalEnd = timeline
      ? timeline.endDate
      : lease.endDate && dateKeyOf(lease.endDate);
    if (
      (before.startDate !== after.startDate ||
        before.endDate !== after.endDate) &&
      after.startDate
    ) {
      if (!currentVersion)
        throw new BadRequestException('历史条款版本不可改动现行租约期限');
      await this.leases.validateContractDates(
        manager,
        lease,
        after.startDate,
        after.endDate ?? null,
      );
    }
    for (const key of [
      'rentAmount',
      'waterUnitPrice',
      'powerUnitPrice',
    ] as const) {
      if (before[key] !== after[key] && after[key] <= 0)
        throw new BadRequestException('租金及水电单价须大于零');
    }
    const { note: previousNote, ...previousFinancialTerms } = before;
    const { note, ...financialTerms } = after;
    const financialChanged =
      hash(previousFinancialTerms) !== hash(financialTerms);
    if (!financialChanged && previousNote === note)
      throw new BadRequestException('请先修改合同内容');
    if (hash(before.fees) !== hash(after.fees))
      await this.validateFees(manager, before.fees, after.fees);
    const plan = financialChanged
      ? await this.charges.preview(
          manager,
          lease,
          version.versionId,
          before,
          after,
        )
      : null;
    if (
      currentVersion &&
      (before.rentCycle !== after.rentCycle ||
        before.startDate !== after.startDate ||
        before.endDate !== after.endDate)
    ) {
      const projected = {
        ...lease,
        billingAnchorDate:
          lease.billingAnchorDate ??
          (plan?.hasIssuedRent ? lease.startDate : null),
        rentCycle: after.rentCycle ?? lease.rentCycle,
        startDate: after.startDate
          ? startOfDay(after.startDate).toDate()
          : lease.startDate,
        endDate: finalEnd ? startOfDay(finalEnd).toDate() : null,
      };
      const from = lease.nextBillingDate
        ? dateKeyOf(lease.nextBillingDate)
        : businessToday();
      this.validatePendingSchedule(projected, lease.rentChanges ?? [], from);
    }
    const lines = (plan?.changes ?? []).map(
      ({ bill, name, collected, refund, amount }) => ({
        ref: bill.ref,
        name,
        periodStart: String(bill.periodStart),
        periodEnd: String(bill.periodEnd),
        collected,
        refund,
        amount,
      }),
    );
    if (plan?.liability)
      lines.push({
        ref: '退租结算',
        name: plan.liability.name,
        periodStart: dateKeyOf(plan.liability.date),
        periodEnd: dateKeyOf(plan.liability.date),
        collected: 0,
        refund: Math.max(0, -plan.liability.amount),
        amount: plan.liability.amount,
      });
    if (plan?.deposit?.delta)
      lines.push({
        ref: plan.deposit.original?.ref ?? '房租押金',
        name: '房租押金',
        periodStart: after.startDate ?? dateKeyOf(lease.startDate),
        periodEnd:
          after.endDate ?? after.startDate ?? dateKeyOf(lease.startDate),
        collected: plan.deposit.deposit?.paidAmount ?? 0,
        refund: plan.deposit.refund,
        amount: plan.deposit.delta,
      });
    if (
      (lines.length ||
        plan?.deposit ||
        plan?.rates.length ||
        plan?.dueDates.length) &&
      !canAdjust
    )
      throw new ForbiddenException('更正涉及已出账费用，需要账单调整权限');
    const nextDate = nextRentAmendmentDate({
      ...lease,
      nextBillingDate: plan?.reopenDate ?? lease.nextBillingDate,
      billingAnchorDate:
        lease.billingAnchorDate ??
        (currentVersion && plan?.hasIssuedRent ? lease.startDate : null),
      rentCycle: currentVersion
        ? (after.rentCycle ?? lease.rentCycle)
        : lease.rentCycle,
      startDate:
        currentVersion && after.startDate
          ? startOfDay(after.startDate).toDate()
          : lease.startDate,
    });

    return {
      before,
      after,
      plan,
      timeline,
      preview: {
        nextBillingDate:
          lease.terminatedAt || (finalEnd && nextDate > finalEnd)
            ? undefined
            : nextDate,
        lines,
        token: hash([
          version.revision,
          after,
          input.reason.trim(),
          plan?.reopenDate,
          plan?.revisions,
          plan?.payments,
          plan?.dueDates,
          lines,
          plan?.deposit?.deposit?.amount,
          plan?.deposit?.deposit?.paidAmount,
        ]),
      },
    };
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
    const depositAmount = input.depositAmount ?? undefined;
    const rentCycle = input.rentCycle ?? undefined;
    const endDate = input.endDate;
    const fees = input.fees?.map(({ name, amount }) => ({
      name: name.trim(),
      amount,
    }));
    if (
      [
        rentAmount,
        paymentDay,
        waterUnitPrice,
        powerUnitPrice,
        fees,
        depositAmount,
        rentCycle,
        endDate,
      ].every((value) => value === undefined)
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
      depositAmount,
      rentCycle,
      endDate,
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
    this.assertAmendable(lease);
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

  /** 在租约锁内校验后续变更仍落在完整账期，并同步最终到期日。 */
  private async savePendingAmendment(
    manager: EntityManager,
    lease: Lease,
    change: LeaseRentChangeRecord,
  ) {
    const { changes, endDate } = await this.projectAmendment(
      manager,
      lease,
      change,
    );
    await this.leases.saveRentChanges(manager, lease.id, changes, endDate);
  }

  /** 新增、修订和撤销都从同一原期限推算最终期限。 */
  private async projectAmendment(
    manager: EntityManager,
    lease: Lease,
    change: LeaseRentChangeRecord,
  ) {
    const currentEnd = lease.endDate ? dateKeyOf(lease.endDate) : null;
    const active = rentChangesForVersion(lease);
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
      { ...lease, endDate: endDate ? startOfDay(endDate).toDate() : null },
      changes,
      change.effectiveDate,
    );
    if (
      !change.cancelledAt &&
      change.endDate !== undefined &&
      change.endDate !== endDate
    )
      await this.leases.validateContractDates(
        manager,
        lease,
        dateKeyOf(lease.startDate),
        change.endDate,
      );
    if (endDate !== currentEnd)
      await this.leases.validateContractDates(
        manager,
        lease,
        dateKeyOf(lease.startDate),
        endDate,
      );
    return { changes, endDate };
  }

  /** 新增和修订协商条款均须保留后续变更的完整出账期。 */
  private validatePendingSchedule(
    lease: Lease,
    changes: LeaseRentChangeRecord[],
    from: string,
  ) {
    const updated = { ...lease, rentChanges: changes };
    if (
      rentChangesForVersion(updated).some(
        (entry) =>
          entry.effectiveDate >= from &&
          ((updated.endDate &&
            entry.effectiveDate > dateKeyOf(updated.endDate)) ||
            nextRentAmendmentDate(updated, entry.effectiveDate) !==
              entry.effectiveDate),
      )
    )
      throw new ConflictException(
        '调整后有待生效变更不在出账日，请先处理该变更',
      );
  }

  private assertAmendable(lease: Lease) {
    if (lease.status !== LeaseStatus.ACTIVE || lease.terminatedAt)
      throw new BadRequestException('仅履约中的出租合同可以处理协商变更');
  }

  /** 核对合同约定费用名称与金额，兼容已有的历史附加费名称。 */
  private async validateFees(
    manager: EntityManager,
    before: { name: string }[],
    after: { name: string; amount: number }[],
  ) {
    const allowed = new Set(
      [...before, ...(await manager.getRepository(FeeType).find())].map(
        (f) => f.name,
      ),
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

  /** 顺序与抄表更正一致，先锁房间表计，再锁租约并重新取条款。 */
  private async lockLease(manager: EntityManager, id: string, replay = false) {
    const repo = manager.getRepository(Lease);
    const lease = await repo.findOneBy({ id });
    if (!lease) throw new NotFoundException('租约不存在');
    await this.charges.lockMeters(manager, lease.roomId);
    await repo.findOneOrFail({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    return this.loadLease(manager, id, replay);
  }

  private async loadLease(manager: EntityManager, id: string, replay = false) {
    const lease = await manager
      .getRepository(Lease)
      .findOne({ where: { id }, relations: { fees: true } });
    if (!lease || !isImportedLeaseManaged(lease.importHandover))
      throw new NotFoundException('租约不存在');
    if (!replay) this.assertEditable(lease);
    return lease;
  }

  private assertEditable(lease: Lease) {
    if (
      lease.legacyStage === LegacyLeaseStage.VOID ||
      lease.legacyStage === LegacyLeaseStage.DRAFT
    )
      throw new BadRequestException('草稿和已作废的合同不能更正录入');
  }
}
