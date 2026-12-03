import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Payment } from '../entities/payment.entity';
import {
  Bill,
  BillAdjustmentType,
  BillSource,
  BillStatus,
} from '../entities/bill.entity';
import { BillCategory } from '../entities/receivable.types';
import { Lease } from '../../leases/entities/lease.entity';
import { MeterType } from '../../apartments/entities/meter.entity';
import { lockRoomMeters } from '../utils/lock-meter-bills';
import { BillingEngineService } from './billing-engine.service';
import { BillDifferencesService } from './bill-differences.service';
import { ExtraBillsService } from './extra-bills.service';

type Terms = Pick<Lease, 'rentAmount' | 'waterUnitPrice' | 'powerUnitPrice'> & {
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
type Plan = { changes: Change[]; rates: { id: string; price: number }[] };

@Injectable()
export class ContractChargeCorrectionsService {
  constructor(
    private readonly engine: BillingEngineService,
    private readonly differences: BillDifferencesService,
    private readonly extras: ExtraBillsService,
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
    const oldFees = new Map(before.fees.map((f) => [f.name, f.amount]));
    const newFees = new Map(after.fees.map((f) => [f.name, f.amount]));
    const changedFees = [
      ...new Set([...oldFees.keys(), ...newFees.keys()]),
    ].filter((name) => oldFees.get(name) !== newFees.get(name));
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
    for (const bill of automatic) {
      if (bill.category === BillCategory.RENT) {
        if (before.rentAmount !== after.rentAmount) add(bill, after.rentAmount);
        for (const name of changedFees) {
          if (issuedFees.has(`${String(bill.billingCycleStart)}/${name}`))
            continue;
          const added = children
            .get(bill.id)
            ?.find((item) => item.addedFeeName === name);
          const target = newFees.get(name) ?? 0;
          if (added) add(added, target, name);
          else if (target > 0) add(bill, target, name, true);
        }
      } else if (
        bill.category === BillCategory.FEE &&
        oldFees.get(bill.name) !== newFees.get(bill.name)
      ) {
        add(bill, newFees.get(bill.name) ?? 0);
      } else if (bill.meterType && !bill.supersededByCheckout) {
        const field =
          bill.meterType === MeterType.WATER
            ? 'waterUnitPrice'
            : 'powerUnitPrice';
        if (before[field] === after[field]) continue;
        rates.push({ id: bill.id, price: after[field] });
        if (bill.totalAmount === null) continue;
        const measured = await this.engine.measureUtilityBill(
          manager,
          bill,
          lease,
          after[field],
        );
        if (measured.amount === null)
          throw new BadRequestException(
            `费用 ${bill.ref} 的读数不完整，请先核对抄表记录`,
          );
        add(bill, measured.amount);
      }
    }
    return {
      changes,
      rates,
      payments,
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
}
