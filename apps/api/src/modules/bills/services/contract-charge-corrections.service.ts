import {
  nextLeaseBillingDate,
  pendingLeaseBillingDay,
} from '../../leases/entities/rental-month';
import { LeaseAmendment } from '../../leases/entities/lease-amendment.entity';
import { ContractDepositBillsService } from './contract-deposit-bills.service';
import {
  businessToday,
  dateKeyOf,
  startOfDay,
} from '../../../common/utils/date.util';
import {
  cycleMonthsOn,
  cycleRentOn,
} from '../../../common/utils/billing-cycle';
import { TerminationReason } from '../../../shared/termination-reason.enum';
import { roundMoney } from '../../../common/utils/money.util';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { CheckoutStatus } from '../../inspections/entities/checkout.entity';
import {
  Settlement,
  SettlementStatus,
} from '../../checkouts/entities/settlement.entity';
import {
  rentMonthStart,
  rentalMonthIndex,
  calculateSettledRent,
} from '../utils/rent-calculator';
import { utilityAmount } from '../utils/utility-amount';
import { MeterReadingsService } from './meter-readings.service';
import { datedTermOn } from '../../../common/utils/dated-rates';
import { leaseFeesOn } from '../../leases/entities/dated-lease-fees';
import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, Not } from 'typeorm';
import { Payment } from '../entities/payment.entity';
import {
  Bill,
  BillAdjustmentType,
  BillSource,
  BillStatus,
} from '../entities/bill.entity';
import { BillCategory } from '../entities/receivable.types';
import { paymentDateOf } from '../utils/rent-calculator';
import {
  Lease,
  RentCycle,
  rentChangesForVersion,
} from '../../leases/entities/lease.entity';
import { MeterType } from '../../apartments/entities/meter.entity';
import { lockRoomMeters } from '../utils/lock-meter-bills';
import { BillingEngineService } from './billing-engine.service';
import { BillDifferencesService } from './bill-differences.service';
import { ExtraBillsService } from './extra-bills.service';

type Terms = Pick<Lease, 'rentAmount' | 'waterUnitPrice' | 'powerUnitPrice'> & {
  paymentDay?: number;
  depositAmount?: number;
  rentCycle?: Lease['rentCycle'];
  startDate?: string;
  endDate?: string | null;
  fees: { name: string; amount: number }[];
};
type Change = {
  bill: Bill;
  name: string;
  target: number;
  amount: number;
  collected: number;
  refund: number;
  addedFee: boolean;
};
type Plan = {
  changes: Change[];
  rates: { id: string; price: number }[];
  dueDates: { id: string; dueDate: Date }[];
  deposit?: Awaited<ReturnType<ContractDepositBillsService['preview']>>;
  liability?: {
    amount: number;
    date: Date;
    checkoutId: string;
    originalBillId?: string;
    name: string;
  };
};

@Injectable()
export class ContractChargeCorrectionsService {
  constructor(
    private readonly engine: BillingEngineService,
    private readonly differences: BillDifferencesService,
    private readonly extras: ExtraBillsService,
    private readonly meters: MeterReadingsService,
    private readonly contractDeposits: ContractDepositBillsService,
  ) {}

  lockMeters(manager: EntityManager, roomId: string) {
    return lockRoomMeters(manager, roomId);
  }

  /** 只在生成原明细的条款版本内逐期重算。新附加费由同周期的房租明细确定期间。 */
  async preview(
    manager: EntityManager,
    lease: Lease,
    versionId: string,
    before: Terms,
    after: Terms,
  ) {
    const repo = manager.getRepository(Bill);
    // 先锁明细再加载核销流水；PostgreSQL 禁止锁定外连接的可空侧。
    await repo.find({
      select: { id: true },
      where: { leaseId: lease.id },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    const bills = await repo.find({
      where: { leaseId: lease.id },
      relations: { allocations: true },
      order: { billingCycleStart: 'ASC', id: 'ASC' },
    });
    const payments = await manager.getRepository(Payment).find({
      select: { id: true, unallocatedAmount: true },
      where: { leaseId: lease.id },
      order: { id: 'ASC' },
    });
    const automatic = bills.filter(
      (b) =>
        [BillSource.INITIAL, BillSource.PERIODIC].includes(b.source) &&
        b.status !== BillStatus.VOID &&
        (b.termsVersionId ?? lease.id) === versionId,
    );
    const changes: Change[] = [];
    const rates: Plan['rates'] = [];
    const dueDates: Plan['dueDates'] = [];
    const oldFees = new Map(before.fees.map((f) => [f.name, f.amount]));
    const newFees = new Map(after.fees.map((f) => [f.name, f.amount]));
    const changedFees = [
      ...new Set([...oldFees.keys(), ...newFees.keys()]),
    ].filter((name) => oldFees.get(name) !== newFees.get(name));
    const revisedFeeAmount = (bill: Bill, name: string) =>
      leaseFeesOn(
        after.fees,
        rentChangesForVersion(lease, versionId),
        bill.billingCycleStart,
      ).find((fee) => fee.name === name)?.amount ?? 0;
    const issuedFees = new Set(
      automatic
        .filter((b) => b.category === BillCategory.FEE)
        .map((b) => `${String(b.billingCycleStart)}/${b.name}`),
    );
    const children = new Map<string, Bill[]>();
    for (const bill of bills) {
      if (!bill.adjustsBillId || bill.status === BillStatus.VOID) continue;
      const group = children.get(bill.adjustsBillId) ?? [];
      group.push(bill);
      children.set(bill.adjustsBillId, group);
    }
    /** 将原项、既有差额和实收折算为用户将确认的一笔差额。 */
    const add = (
      bill: Bill,
      target: number,
      name = bill.name,
      addedFee = false,
    ) => {
      if (
        ![BillStatus.UNPAID, BillStatus.PAID, BillStatus.PARTIAL].includes(
          bill.status,
        ) ||
        bill.totalAmount == null
      )
        throw new BadRequestException(`请先核对费用 ${bill.ref} 的处置状态`);
      const related = children.get(bill.id) ?? [];
      const { amount, collected, refund } = addedFee
        ? { amount: target, collected: 0, refund: 0 }
        : this.differences.chargeDifference(bill, related, target);
      if (amount)
        changes.push({
          bill,
          name,
          target,
          amount,
          collected,
          refund,
          addedFee,
        });
    };
    const settlement = lease.terminatedAt
      ? await manager.getRepository(Settlement).findOne({
          where: {
            checkout: { leaseId: lease.id, status: CheckoutStatus.SETTLED },
            status: Not(SettlementStatus.VOID),
          },
          relations: { checkout: true },
          order: { createdAt: 'DESC' },
        })
      : null;
    const cycleCorrections = (
      await manager.getRepository(LeaseAmendment).find({
        where: { leaseId: lease.id },
        order: { createdAt: 'ASC', id: 'ASC' },
      })
    ).filter(
      (entry) =>
        entry.correction?.versionId === versionId &&
        entry.before.rentCycle !== entry.after.rentCycle &&
        Object.values(RentCycle).includes(entry.before.rentCycle as RentCycle),
    );
    const agreements = rentChangesForVersion(lease, versionId);
    const firstRent = automatic.find(
      (bill) => bill.category === BillCategory.RENT,
    );
    for (const bill of automatic) {
      if (
        after.paymentDay !== undefined &&
        before.paymentDay !== after.paymentDay &&
        !bill.amountLockedAt &&
        bill.status !== BillStatus.PAID
      ) {
        const dueDate = paymentDateOf(
          bill.billingCycleStart,
          datedTermOn(
            bill.billingCycleStart,
            'paymentDay',
            after.paymentDay,
            agreements,
          ),
        );
        if (
          before.paymentDay === undefined ||
          datedTermOn(
            bill.billingCycleStart,
            'paymentDay',
            before.paymentDay,
            agreements,
          ) !==
            datedTermOn(
              bill.billingCycleStart,
              'paymentDay',
              after.paymentDay,
              agreements,
            )
        )
          dueDates.push({ id: bill.id, dueDate });
      }
      if (bill.category === BillCategory.RENT) {
        const beforeCycle = before.rentCycle ?? lease.rentCycle;
        const afterCycle = after.rentCycle ?? lease.rentCycle;
        const day = bill.billingCycleStart;
        const issuedCycle = cycleCorrections.find(
          (entry) => entry.createdAt >= bill.createdAt,
        )?.before.rentCycle as RentCycle | undefined;
        const originalMonths = cycleMonthsOn(
          day,
          issuedCycle ?? beforeCycle,
          agreements,
        );
        const beforeRent = roundMoney(
          (cycleRentOn(day, before.rentAmount, beforeCycle, agreements) *
            originalMonths) /
            cycleMonthsOn(day, beforeCycle, agreements),
        );
        const normalizedRent = roundMoney(
          (cycleRentOn(day, after.rentAmount, afterCycle, agreements) *
            originalMonths) /
            cycleMonthsOn(day, afterCycle, agreements),
        );
        const beforeEnd = datedTermOn(
          day,
          'endDate',
          before.endDate,
          agreements,
        );
        const afterEnd = datedTermOn(day, 'endDate', after.endDate, agreements);
        const datesChanged =
          before.startDate !== after.startDate || beforeEnd !== afterEnd;
        if (datesChanged || normalizedRent !== beforeRent) {
          const start = startOfDay(bill.billingCycleStart);
          const anchor =
            lease.billingAnchorDate ?? before.startDate ?? lease.startDate;
          const end = rentMonthStart(
            anchor,
            rentalMonthIndex(anchor, bill.billingCycleStart) + originalMonths,
          ).subtract(1, 'day');
          const coveredRent = (
            terms: Terms,
            endDate: Terms['endDate'],
            fullRent: number,
          ) => {
            const from =
              terms.startDate && start.isBefore(terms.startDate, 'day')
                ? startOfDay(terms.startDate)
                : start;
            const to =
              endDate && end.isAfter(endDate, 'day')
                ? startOfDay(endDate)
                : end;
            const inPeriod = roundMoney(
              (fullRent * Math.max(0, to.diff(from, 'day') + 1)) /
                (end.diff(start, 'day') + 1),
            );
            const earlierMonths =
              versionId === lease.id &&
              dateKeyOf(anchor) === dateKeyOf(bill.billingCycleStart) &&
              terms.startDate &&
              start.isAfter(terms.startDate, 'day')
                ? start.diff(startOfDay(terms.startDate), 'month', true)
                : 0;
            return addMoney(
              inPeriod,
              roundMoney((fullRent * earlierMonths) / originalMonths),
            );
          };
          const afterRent =
            settlement && !datesChanged
              ? normalizedRent
              : coveredRent(after, afterEnd, normalizedRent);
          const target = settlement
            ? this.settledRentTarget(
                lease,
                settlement,
                originalMonths,
                bill,
                children.get(bill.id) ?? [],
                datesChanged
                  ? coveredRent(before, beforeEnd, beforeRent)
                  : beforeRent,
                afterRent,
              )
            : afterRent;
          add(bill, target);
        }
        for (const name of changedFees) {
          if (issuedFees.has(`${String(bill.billingCycleStart)}/${name}`))
            continue;
          const added = children
            .get(bill.id)
            ?.find((item) => item.addedFeeName === name);
          const target = revisedFeeAmount(bill, name);
          if (added) add(added, target, name);
          else if (target > 0) add(bill, target, name, true);
        }
      } else if (
        bill.category === BillCategory.FEE &&
        oldFees.get(bill.name) !== newFees.get(bill.name)
      ) {
        add(bill, revisedFeeAmount(bill, bill.name));
      } else if (bill.meterType && !bill.supersededByCheckout) {
        const field =
          bill.meterType === MeterType.WATER
            ? 'waterUnitPrice'
            : 'powerUnitPrice';
        const price = datedTermOn(
          bill.billingCycleStart,
          field,
          after[field],
          agreements,
        );
        if (
          datedTermOn(
            bill.billingCycleStart,
            field,
            before[field],
            agreements,
          ) === price
        )
          continue;
        rates.push({ id: bill.id, price });
        if (bill.totalAmount === null) continue;
        const measured = await this.engine.measureUtilityBill(
          manager,
          bill,
          lease,
          price,
        );
        if (measured.amount === null)
          throw new BadRequestException(
            `费用 ${bill.ref} 的读数不完整，请先核对抄表记录`,
          );
        add(bill, measured.amount);
      }
    }
    if (
      settlement?.checkout.terminateDate &&
      versionId === (lease.termsVersionId ?? lease.id)
    ) {
      for (const bill of bills) {
        if (
          bill.source !== BillSource.SETTLEMENT ||
          !bill.meterType ||
          bill.status === BillStatus.VOID
        )
          continue;
        const field =
          bill.meterType === MeterType.WATER
            ? 'waterUnitPrice'
            : 'powerUnitPrice';
        const finalValue =
          bill.meterType === MeterType.WATER
            ? settlement.checkout.finalWaterReading
            : settlement.checkout.finalPowerReading;
        const day = settlement.checkout.terminateDate;
        const previousPrice = datedTermOn(
          day,
          field,
          before[field],
          agreements,
        );
        const nextPrice = datedTermOn(day, field, after[field], agreements);
        if (previousPrice === nextPrice) continue;
        if (finalValue == null)
          throw new BadRequestException('原结算缺少终表读数，请核对原结算');
        const context = await this.meters.finalMeterContext(
          lease,
          bill.meterType,
          bill.periodStart,
          day,
          manager,
        );
        if (context.billingStartValue == null)
          throw new BadRequestException('原结算缺少起算读数，请核对原结算');
        const previousAmount = utilityAmount(
          context.billingStartValue,
          finalValue,
          previousPrice,
        );
        const effectiveAmount = addMoney(
          bill.totalAmount ?? 0,
          ...(children.get(bill.id) ?? [])
            .filter((item) => item.meterType === bill.meterType)
            .map((item) => item.totalAmount ?? 0),
        );
        if (previousAmount !== effectiveAmount)
          throw new BadRequestException(
            '原结算读数与账单无法核对，请检查尾期水电',
          );
        add(
          bill,
          utilityAmount(context.billingStartValue, finalValue, nextPrice),
        );
      }
    }
    const deposit =
      !lease.terminatedAt &&
      versionId === (lease.termsVersionId ?? lease.id) &&
      after.depositAmount !== undefined &&
      before.depositAmount !== after.depositAmount &&
      !agreements.some(
        (change) =>
          change.depositAmount !== undefined &&
          (change.effectiveDate <= businessToday() ||
            (lease.nextBillingDate &&
              change.effectiveDate < dateKeyOf(lease.nextBillingDate))),
      )
        ? await this.contractDeposits.preview(
            manager,
            lease,
            after.depositAmount,
          )
        : undefined;
    let liability: Plan['liability'];
    const checkout = settlement?.checkout;
    if (
      settlement &&
      checkout?.terminateDate &&
      after.depositAmount !== undefined &&
      versionId === (lease.termsVersionId ?? lease.id)
    ) {
      const reason = settlement.terminationReason;
      const day = dateKeyOf(checkout.terminateDate);
      const previousEnd =
        before.endDate === undefined
          ? settlement.liabilityEndDate
          : datedTermOn(day, 'endDate', before.endDate, agreements);
      const nextEnd =
        after.endDate === undefined
          ? previousEnd
          : datedTermOn(day, 'endDate', after.endDate, agreements);
      const sign =
        reason === TerminationReason.TENANT
          ? 1
          : reason === TerminationReason.LANDLORD
            ? -1
            : 0;
      const previous =
        previousEnd && day < dateKeyOf(previousEnd)
          ? datedTermOn(
              day,
              'depositAmount',
              before.depositAmount ?? lease.depositAmount,
              agreements,
            )
          : 0;
      const next =
        nextEnd && day < dateKeyOf(nextEnd)
          ? datedTermOn(day, 'depositAmount', after.depositAmount, agreements)
          : 0;
      const amount = roundMoney(sign * subMoney(next, previous));
      if (amount) {
        const name = sign > 0 ? '提前退租违约金差额' : '提前退租赔偿差额';
        const original = bills.find(
          (bill) =>
            checkout.settlementBillIds.includes(bill.id) &&
            bill.category === BillCategory.OTHER &&
            (bill.totalAmount ?? 0) > 0 &&
            bill.name.startsWith(
              sign > 0 ? '提前退租违约金' : '提前退租赔偿',
            ) &&
            bill.status !== BillStatus.VOID,
        );
        liability = {
          amount,
          name,
          date: checkout.terminateDate,
          checkoutId: checkout.id,
          originalBillId: original?.id,
        };
      }
    }
    let reopenDate: Date | undefined;
    if (
      lease.billingAnchorDate &&
      lease.nextBillingDate &&
      before.startDate &&
      after.startDate &&
      after.startDate < before.startDate &&
      versionId === lease.id &&
      !lease.terminatedAt
    ) {
      const projected = {
        ...lease,
        startDate: startOfDay(after.startDate).toDate(),
        nextBillingDate: null,
      };
      const issued = new Set(
        automatic
          .filter((bill) => bill.category === BillCategory.RENT)
          .map((bill) => dateKeyOf(bill.billingCycleStart)),
      );
      let day = pendingLeaseBillingDay(projected);
      while (
        day.isBefore(before.startDate, 'day') &&
        day.isBefore(lease.nextBillingDate, 'day')
      ) {
        if (!issued.has(day.format('YYYY-MM-DD'))) {
          reopenDate = day.toDate();
          break;
        }
        day = nextLeaseBillingDate(projected, day.toDate());
      }
    }
    return {
      changes,
      deposit,
      liability,
      rates,
      dueDates,
      payments,
      reopenDate,
      hasIssuedRent: Boolean(firstRent),
      revisions: bills.map((b) => [
        b.id,
        b.revision,
        b.status,
        b.paidAmount,
        b.settlementOffsetAmount,
        b.updatedAt,
      ]),
    };
  }

  /** 已确认的差额合开新账单；待抄费用保存正确单价，后续确认时使用。 */
  async apply(
    manager: EntityManager,
    lease: Lease,
    plan: Plan,
    correction: { id: string; userId: string; reason: string },
  ) {
    const statementId = correction.id;
    if (plan.deposit)
      await this.contractDeposits.apply(
        manager,
        lease,
        plan.deposit,
        correction,
      );
    if (plan.liability)
      await this.extras.create(
        lease,
        {
          name: plan.liability.name,
          category: BillCategory.OTHER,
          amount: plan.liability.amount,
          adjustmentType:
            plan.liability.amount < 0
              ? BillAdjustmentType.REDUCTION
              : BillAdjustmentType.SUPPLEMENT,
          adjustsBillId: plan.liability.originalBillId,
          adjustmentCheckoutId: plan.liability.originalBillId
            ? undefined
            : plan.liability.checkoutId,
          correctionId: correction.id,
          periodStart: plan.liability.date,
          periodEnd: plan.liability.date,
          note: correction.reason,
        },
        manager,
        { statementId },
      );
    await this.updateOpenDueDates(manager, plan.dueDates);
    for (const { id, price } of plan.rates)
      await manager.getRepository(Bill).update(id, { meterUnitPrice: price });
    for (const { bill, name, target, addedFee } of plan.changes) {
      if (addedFee) {
        await this.extras.create(
          lease,
          {
            name,
            addedFeeName: name,
            category: BillCategory.FEE,
            amount: target,
            adjustsBillId: bill.id,
            adjustmentType: BillAdjustmentType.SUPPLEMENT,
            correctionId: correction.id,
            periodStart: bill.periodStart,
            periodEnd: bill.periodEnd,
            note: correction.reason,
          },
          manager,
          { statementId },
        );
      } else {
        bill.lease = lease;
        await this.differences.correctChargeAmount(
          manager,
          bill,
          target,
          correction,
          statementId,
        );
      }
    }
  }

  /** 用原结算入住范围试算新旧条款的差，只为这笔差额出新单。 */
  private settledRentTarget(
    lease: Lease,
    settlement: Settlement,
    cycleMonths: number,
    bill: Bill,
    adjustments: Bill[],
    before: number,
    after: number,
  ) {
    const terminateDate = settlement.checkout.terminateDate;
    if (!terminateDate)
      throw new BadRequestException('原结算缺少退租日期，请核对原结算');
    const period = {
      leaseStart: lease.billingAnchorDate ?? lease.startDate,
      periodStart: bill.periodStart,
      cycleMonths,
      terminateDate,
      dailyStart: settlement.dailyRentStartDate ?? undefined,
      dailyRent: settlement.dailyRent ?? undefined,
    };
    const delta = subMoney(
      calculateSettledRent({ ...period, periodAmount: after }),
      calculateSettledRent({ ...period, periodAmount: before }),
    );
    return addMoney(
      bill.totalAmount ?? 0,
      ...adjustments
        .filter((item) => item.correctionId && !item.addedFeeName)
        .map((item) => item.totalAmount ?? 0),
      delta,
    );
  }

  /** 更新仍可修改的应收；只在整张账单的有效费用都受影响时修改单头。 */
  private async updateOpenDueDates(
    manager: EntityManager,
    dates: Plan['dueDates'],
  ) {
    if (!dates.length) return;
    const byDay = new Map<string, string[]>();
    for (const { id, dueDate } of dates) {
      await manager.getRepository(Bill).update(id, { dueDate });
      const day = dueDate.toISOString().slice(0, 10);
      const ids = byDay.get(day) ?? [];
      ids.push(id);
      byDay.set(day, ids);
    }
    for (const [day, ids] of byDay) {
      await manager.query(
        `UPDATE bill_statements s SET "dueDate"=$1::date
        WHERE EXISTS (SELECT 1 FROM bill_statement_items i WHERE i."statementId"=s.id AND i."billId"=ANY($2::uuid[]))
          AND NOT EXISTS (
            SELECT 1 FROM bill_statement_items i JOIN bills b ON b.id=i."billId"
            WHERE i."statementId"=s.id AND b."deletedAt" IS NULL AND b.status <> 'VOID'
              AND NOT (b.id=ANY($2::uuid[]))
          )`,
        [day, ids],
      );
    }
  }
}
