import { requireBillAmount } from '../entities/bill.entity';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { addMoney } from '../../../common/utils/money.util';
import { isImportedLeaseManaged } from '../../leases';
import { Lease, isHandedOver } from '../../leases/entities/lease.entity';
import { RecordPaymentDto } from '../dto/record-payment.dto';
import { Payment } from '../entities/payment.entity';
import { collectibleAmount } from '../utils/bill-amounts';
import { CreateBillDifferenceDto } from '../dto/create-bill-difference.dto';
import {
  Bill,
  BillAdjustmentType,
  BillSource,
  BillStatus,
} from '../entities/bill.entity';
import { AmountConfirmation, BillCategory } from '../entities/receivable.types';
import { billSnapshot, recordBillAudit } from '../utils/bill-audit';
import { PaymentsService } from './payments.service';
import { ExtraBillsService } from './extra-bills.service';

const differenceNames = {
  [BillAdjustmentType.SUPPLEMENT]: '补收',
  [BillAdjustmentType.REDUCTION]: '减免',
  [BillAdjustmentType.REFUND]: '退款',
};

/** 出账后通过关联差额账单办理补收、抵扣和退付。 */
@Injectable()
export class BillDifferencesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly payments: PaymentsService,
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
      const existing = await this.lockDifferenceRequest(
        manager,
        input.requestId,
      );
      if (existing) return this.replay(existing, id, input, amount, reason);
      this.assertAllowed(bill, input, reason);
      await this.assertReductionAvailable(bill, amount, input.type, manager);
      return this.issueDifference(
        manager,
        bill,
        input.type,
        amount,
        reason,
        operatorId,
        [bill],
        input.requestId,
      );
    });
  }

  /** 单项优惠收款将减免单、非现金抵扣与实收一起提交，重试核对两笔事实。 */
  async collectWithReduction(
    id: string | undefined,
    dto: RecordPaymentDto,
    userId: string,
    canAdjust: boolean,
    leaseId?: string,
  ) {
    if (!canAdjust) throw new ForbiddenException('收款减免需要账单调整权限');
    if (!id) throw new BadRequestException('请指定一项需要减免的费用');
    const { discountAmount = 0, ...cash } = dto;
    return this.dataSource.transaction(async (manager) => {
      const bill = await this.lockOriginalBill(id, manager);
      if (leaseId && bill.leaseId !== leaseId)
        throw new BadRequestException('指定费用不属于本租约');
      const reason = dto.note?.trim() || '收款时减免';
      const input = {
        type: BillAdjustmentType.REDUCTION,
        amount: discountAmount,
        reason,
        requestId: dto.requestId,
        revision: bill.revision,
      };
      const existing = await this.lockDifferenceRequest(manager, dto.requestId);
      if (existing) {
        this.replay(existing, id, input, -discountAmount, reason);
        if (
          !(await manager
            .getRepository(Payment)
            .existsBy({ requestId: dto.requestId }))
        )
          throw new ConflictException('该请求编号已用于独立差额单');
      } else {
        this.assertAllowed(bill, input, reason);
        if (discountAmount >= collectibleAmount(bill))
          throw new BadRequestException(
            '同时收款时，减免后该费用须仍有待收金额',
          );
        await this.assertReductionAvailable(
          bill,
          -discountAmount,
          input.type,
          manager,
        );
        await this.issueDifference(
          manager,
          bill,
          input.type,
          -discountAmount,
          reason,
          userId,
          [bill],
          dto.requestId,
        );
      }
      return this.payments.recordBillPayment(
        id,
        userId,
        cash,
        manager,
        'reduction',
      );
    });
  }

  /** 相同请求编号即使误用于不同租约，也必须先核对已开差额单再写入。 */
  private async lockDifferenceRequest(
    manager: EntityManager,
    requestId: string,
  ) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))',
      [requestId],
    );
    return manager.getRepository(Bill).findOneBy({ id: requestId });
  }

  /** 同一表计再次更正时只出与上一次有效计量结果之间的差额。 */
  async correctMeterAmount(
    manager: EntityManager,
    bill: Bill,
    measured: number,
    correction: { reason: string; userId: string },
    statementId?: string,
  ) {
    return this.correctChargeAmount(
      manager,
      bill,
      measured,
      correction,
      statementId,
    );
  }

  /** 汇总同项更正及实收，保留其他人工减免并校验实际可抵扣、可退额度。 */
  chargeDifference(bill: Bill, related: Bill[], target: number) {
    const adjustments = related.filter(
      (item) => !item.addedFeeName && item.status !== BillStatus.VOID,
    );
    const matching = adjustments.filter((item) =>
      bill.meterType
        ? item.meterType === bill.meterType
        : Boolean(item.correctionId),
    );
    const amount = addMoney(
      target,
      -requireBillAmount(bill),
      ...matching.map((item) => -requireBillAmount(item)),
    );
    const debits = [
      bill,
      ...matching.filter((item) => requireBillAmount(item) > 0),
    ];
    const collected = addMoney(
      ...debits.map((item) =>
        addMoney(
          item.openingPaidAmount ?? 0,
          ...(item.allocations ?? []).map((a) => a.amount),
        ),
      ),
    );
    const outstanding = addMoney(
      ...debits.map((item) =>
        Math.max(0, addMoney(requireBillAmount(item), -item.paidAmount)),
      ),
    );
    if (amount < 0) {
      if (debits.some((item) => item.status === BillStatus.WRITTEN_OFF))
        throw new BadRequestException('该项费用已有核销处置，请先核对账务');
      const net = addMoney(
        requireBillAmount(bill),
        ...adjustments.map(requireBillAmount),
      );
      const available = addMoney(
        collected,
        outstanding,
        ...adjustments
          .filter((item) => requireBillAmount(item) < 0)
          .map((item) =>
            addMoney(requireBillAmount(item), -item.settlementOffsetAmount),
          ),
      );
      if (-amount > Math.min(net, available))
        throw new BadRequestException(
          '费用调减超过剩余应收与可退实收，请核对减免记录',
        );
    }
    return {
      amount,
      debits,
      collected,
      refund: Math.max(0, addMoney(-amount, -outstanding)),
    };
  }

  /** 在调用方事务中生成差额，并从原费用及其补收明细抵扣未收款。 */
  async correctChargeAmount(
    manager: EntityManager,
    bill: Bill,
    target: number,
    correction: { reason: string; userId: string; id?: string },
    statementId?: string,
  ) {
    const repo = manager.getRepository(Bill);
    const originals = await repo.find({
      where: [{ id: bill.id }, { adjustsBillId: bill.id }],
      relations: { allocations: true },
      order: { id: 'ASC' },
    });
    const original = originals.find((item) => item.id === bill.id)!;
    const { amount, debits } = this.chargeDifference(
      original,
      originals.filter((item) => item.id !== bill.id),
      target,
    );
    if (!amount) return bill;
    return this.issueDifference(
      manager,
      bill,
      amount > 0 ? BillAdjustmentType.SUPPLEMENT : BillAdjustmentType.REDUCTION,
      amount,
      correction.reason,
      correction.userId,
      debits,
      undefined,
      bill.meterType,
      statementId,
      correction.id,
    );
  }

  /** 负差额先核销同项未收款，再按余额登记实际退付。 */
  private async issueDifference(
    manager: EntityManager,
    bill: Bill,
    type: BillAdjustmentType,
    amount: number,
    reason: string,
    operatorId: string,
    debits: Bill[],
    requestId?: string,
    meterType?: Bill['meterType'],
    statementId?: string,
    correctionId?: string,
  ) {
    const repo = manager.getRepository(Bill);
    const { bill: difference } = await this.extraBills.create(
      bill.lease,
      {
        name: `${bill.name}（${differenceNames[type]}）`,
        category: bill.category,
        amount,
        correctionId,
        adjustmentType: type,
        adjustsBillId: bill.id,
        meterType: meterType ?? undefined,
        periodStart: bill.periodStart,
        periodEnd: bill.periodEnd,
        note: reason,
      },
      manager,
      { id: requestId, statementId },
    );
    let remaining = type === BillAdjustmentType.REDUCTION ? -amount : 0;
    for (const debit of debits) {
      if (remaining <= 0) break;
      const offset = Math.min(
        remaining,
        Math.max(0, addMoney(requireBillAmount(debit), -debit.paidAmount)),
      );
      if (!offset) continue;
      await repo.increment({ id: debit.id }, 'settlementOffsetAmount', offset);
      await repo.decrement(
        { id: difference.id },
        'settlementOffsetAmount',
        offset,
      );
      await this.payments.refreshBillTotals(debit.id, manager);
      remaining = addMoney(remaining, -offset);
    }
    await this.payments.refreshBillTotals(difference.id, manager);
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
        adjustmentType: type,
        differenceAmount: amount,
      },
    );
    return repo.findOneByOrFail({ id: difference.id });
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
    if (
      bill.adjustmentType ||
      ![BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PAID].includes(
        bill.status,
      ) ||
      requireBillAmount(bill) < 0
    )
      throw new BadRequestException('仅有效的已出账费用可开具差额调整单');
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
    type: BillAdjustmentType,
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
      requireBillAmount(bill),
      ...differences
        .filter(
          (item) =>
            item.adjustmentType &&
            item.status !== BillStatus.VOID &&
            requireBillAmount(item) < 0,
        )
        .map((item) => requireBillAmount(item)),
    );
    const reservedCash = addMoney(
      ...differences
        .filter(
          (item) =>
            item.status !== BillStatus.VOID && (item.totalAmount ?? 0) < 0,
        )
        .map((item) =>
          addMoney(-(item.totalAmount ?? 0), item.settlementOffsetAmount),
        ),
    );
    const outstanding =
      type === BillAdjustmentType.REDUCTION
        ? Math.max(0, addMoney(requireBillAmount(bill), -bill.paidAmount))
        : 0;
    const limit = Math.min(
      remaining,
      addMoney(outstanding, cashReceived, -reservedCash),
    );
    if (-amount > limit)
      throw new BadRequestException(
        `本次差额超过可用额度 ¥${Math.max(0, limit).toFixed(2)}`,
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
