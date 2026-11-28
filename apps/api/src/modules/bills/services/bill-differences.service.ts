import { requireBillAmount } from '../entities/bill.entity';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { addMoney } from '../../../common/utils/money.util';
import { isImportedLeaseManaged } from '../../leases';
import { Lease, isHandedOver } from '../../leases/entities/lease.entity';
import { CreateBillDifferenceDto } from '../dto/create-bill-difference.dto';
import {
  Bill,
  BillAdjustmentType,
  BillSource,
  BillStatus,
} from '../entities/bill.entity';
import { AmountConfirmation, BillCategory } from '../entities/receivable.types';
import { billSnapshot, recordBillAudit } from '../utils/bill-audit';
import { ExtraBillsService } from './extra-bills.service';

const differenceNames = {
  [BillAdjustmentType.SUPPLEMENT]: '补收',
  [BillAdjustmentType.REDUCTION]: '减免',
  [BillAdjustmentType.REFUND]: '退款',
};

/** 已结清原单不改金额、不改核销；差额由独立账单收退。 */
@Injectable()
export class BillDifferencesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly extraBills: ExtraBillsService,
  ) {}

  /** 租约锁与原单锁串行化校验、累计减额和开单；重试返回同一张单。 */
  async create(id: string, input: CreateBillDifferenceDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      const bill = await this.lockOriginalBill(id, manager);
      const amount =
        input.type === BillAdjustmentType.SUPPLEMENT
          ? input.amount
          : -input.amount;
      const reason = input.reason.trim();
      const existing = await manager
        .getRepository(Bill)
        .findOneBy({ id: input.requestId });
      if (existing) return this.replay(existing, id, input, amount, reason);
      this.assertAllowed(bill, input, reason);
      await this.assertReductionAvailable(bill, amount, manager);
      const { bill: difference } = await this.extraBills.create(
        bill.lease,
        {
          name: `${bill.name}（${differenceNames[input.type]}）`,
          category: bill.category,
          amount,
          adjustmentType: input.type,
          adjustsBillId: bill.id,
          periodStart: bill.periodStart,
          periodEnd: bill.periodEnd,
          note: reason,
        },
        manager,
        { id: input.requestId },
      );
      await recordBillAudit(
        manager,
        bill,
        'DIFFERENCE_CREATED',
        reason,
        operatorId,
        {
          ...billSnapshot(bill),
          adjustmentBillId: difference.id,
          adjustmentBillRef: difference.ref,
          adjustmentType: input.type,
          differenceAmount: amount,
        },
      );
      return difference;
    });
  }

  /** 与收退款一致，先锁租约再锁单据，避免交叉锁顺序。 */
  private async lockOriginalBill(id: string, manager: EntityManager) {
    const repo = manager.getRepository(Bill);
    const target = await repo.findOneBy({ id });
    if (!target) throw new NotFoundException('账单不存在');
    await manager.getRepository(Lease).findOne({
      where: { id: target.leaseId },
      lock: { mode: 'pessimistic_write' },
    });
    await repo.findOneOrFail({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    return repo.findOneOrFail({
      where: { id },
      relations: { lease: true, allocations: true },
    });
  }

  /** 押金、退租和历史导入继续使用各自纠错流程。 */
  private assertAllowed(
    bill: Bill,
    input: CreateBillDifferenceDto,
    reason: string,
  ) {
    if (isHandedOver(bill.lease))
      throw new BadRequestException('租约已交割，账单只供查阅');
    if (!isImportedLeaseManaged(bill.lease?.importHandover))
      throw new BadRequestException('该账单不允许经营金额调整');
    if (bill.status !== BillStatus.PAID || requireBillAmount(bill) < 0)
      throw new BadRequestException('仅已结清的非负应收账单可开具差额调整单');
    if (
      [BillSource.DEPOSIT, BillSource.SETTLEMENT, BillSource.HISTORY].includes(
        bill.source,
      ) ||
      bill.category === BillCategory.DEPOSIT
    )
      throw new BadRequestException(
        '押金、结算及外部导入账单请使用对应业务纠错流程',
      );
    if (bill.confirmation !== AmountConfirmation.CONFIRMED)
      throw new BadRequestException('未确认费用不能开具差额调整单');
    if (bill.revision !== input.revision)
      throw new ConflictException('账单已变化，请刷新后重新确认');
    if (!reason) throw new BadRequestException('请填写调整原因');
  }

  /** 原单减免和退款合计不得超过原单金额，作废差额单不占额度。 */
  private async assertReductionAvailable(
    bill: Bill,
    amount: number,
    manager: EntityManager,
  ) {
    if (amount > 0) return;
    const differences = await manager
      .getRepository(Bill)
      .findBy({ adjustsBillId: bill.id });
    const cashReceived = addMoney(
      bill.openingPaidAmount ?? 0,
      ...(bill.allocations ?? []).map((item) => item.amount),
    );
    const remaining = addMoney(
      Math.min(requireBillAmount(bill), cashReceived),
      ...differences
        .filter(
          (item) =>
            item.adjustmentType &&
            item.status !== BillStatus.VOID &&
            requireBillAmount(item) < 0,
        )
        .map((item) => requireBillAmount(item)),
    );
    if (-amount > remaining)
      throw new BadRequestException(
        `累计减免或退款不能超过原单实收金额，剩余可调减 ¥${remaining.toFixed(2)}`,
      );
  }

  /** 相同请求键只能重放同一原单、类型、差额和原因。 */
  private replay(
    existing: Bill,
    id: string,
    input: CreateBillDifferenceDto,
    amount: number,
    reason: string,
  ) {
    if (
      existing.adjustsBillId !== id ||
      existing.adjustmentType !== input.type ||
      existing.totalAmount !== amount ||
      existing.note !== reason
    )
      throw new ConflictException('同一 requestId 不能用于不同差额调整请求');
    return existing;
  }
}
