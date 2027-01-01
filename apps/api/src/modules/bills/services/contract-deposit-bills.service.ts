import { ConflictException, Injectable } from '@nestjs/common';
import { EntityManager, Not } from 'typeorm';
import { Lease } from '../../leases/entities/lease.entity';
import { DepositType } from '../../deposit-accounts/entities/deposit.entity';
import { DepositService, depositAvailable } from '../../deposit-accounts';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { Bill, BillAdjustmentType, BillStatus } from '../entities/bill.entity';
import { BillCategory } from '../entities/receivable.types';
import { BillDifferencesService } from './bill-differences.service';
import { ExtraBillsService } from './extra-bills.service';

@Injectable()
export class ContractDepositBillsService {
  constructor(
    private readonly deposits: DepositService,
    private readonly differences: BillDifferencesService,
    private readonly extras: ExtraBillsService,
  ) {}

  /** 预览押金变动；结转实收不重复出账。原单可在结清后继续关联差额单。 */
  async preview(manager: EntityManager, lease: Lease, amount: number) {
    const deposit = (await this.deposits.findByLeaseId(lease.id, manager)).find(
      (item) => item.type === DepositType.ROOM,
    );
    const old = deposit?.amount ?? 0;
    if (
      deposit &&
      amount < old &&
      (await manager.existsBy(Bill, {
        leaseId: lease.id,
        category: BillCategory.DEPOSIT,
        depositType: DepositType.ROOM,
        status: BillStatus.REFUND_PENDING,
      }))
    )
      throw new ConflictException('已有待退房租押金，请先处理原退款单');
    const original = deposit?.billId
      ? await manager.getRepository(Bill).findOne({
          where: { id: deposit.billId, status: Not(BillStatus.VOID) },
          relations: { allocations: true },
        })
      : null;
    const related = original
      ? await manager.getRepository(Bill).find({
          where: { adjustsBillId: original.id, status: Not(BillStatus.VOID) },
          relations: { allocations: true },
        })
      : [];
    const target = original
      ? Math.max(
          0,
          addMoney(
            original.totalAmount ?? 0,
            ...related
              .filter((row) => row.correctionId)
              .map((row) => row.totalAmount ?? 0),
            subMoney(amount, old),
          ),
        )
      : subMoney(amount, deposit?.paidAmount ?? 0);
    const delta = original
      ? this.differences.chargeDifference(original, related, target)
      : null;
    const nominalRefund = delta?.refund ?? Math.max(0, -target);
    const reserved = addMoney(
      ...related
        .filter((row) => row.status === BillStatus.REFUND_PENDING)
        .map((row) => subMoney(row.paidAmount, row.totalAmount ?? 0)),
    );
    if (
      deposit &&
      nominalRefund > 0 &&
      addMoney(nominalRefund, reserved) > depositAvailable(deposit)
    )
      throw new ConflictException('押金已部分退还或抵扣，可退余额不足');
    // 原单的实收没有扣除独立退押和抵扣。先保留未收冲减，再限制本次新增待退。
    const excess = deposit
      ? Math.max(
          0,
          subMoney(depositAvailable(deposit), addMoney(amount, reserved)),
        )
      : 0;
    const refund = Math.min(nominalRefund, excess);
    const alreadyReleased = subMoney(nominalRefund, refund);
    return {
      amount,
      target: addMoney(target, alreadyReleased),
      original,
      deposit,
      delta: addMoney(delta?.amount ?? target, alreadyReleased),
      refund,
    };
  }

  /** 与合同或账期出账一起提交，现金变动由后续收退款登记。 */
  async apply(
    manager: EntityManager,
    lease: Lease,
    plan: Awaited<ReturnType<ContractDepositBillsService['preview']>>,
    change: { id: string; userId: string; reason: string; date?: Date },
  ) {
    const deposit = await this.deposits.setContractAmount(
      lease.id,
      plan.amount,
      manager,
    );
    if (!deposit || !plan.delta) return undefined;
    if (plan.original) {
      plan.original.lease = lease;
      const row = await this.differences.correctChargeAmount(
        manager,
        plan.original,
        plan.target,
        change,
        change.id,
      );
      return row.id;
    }
    const { bill } = await this.extras.create(
      lease,
      {
        name: plan.delta < 0 ? '房租押金冲减' : '房租押金补差',
        category: BillCategory.DEPOSIT,
        depositType: DepositType.ROOM,
        amount: plan.delta,
        adjustmentType:
          plan.delta < 0
            ? BillAdjustmentType.REDUCTION
            : BillAdjustmentType.SUPPLEMENT,
        correctionId: change.id,
        periodStart: change.date,
        periodEnd: change.date,
        note: change.reason,
      },
      manager,
      { statementId: change.id, dueDate: change.date },
    );
    await this.deposits.linkToBill(deposit.id, { billId: bill.id }, manager);
    return bill.id;
  }
}
