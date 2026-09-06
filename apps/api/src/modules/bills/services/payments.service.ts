import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { paginate } from '../../../common/utils/paginate';
import {
  addMoney,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { DepositStatus } from '../../leases/entities/deposit.entity';
import { DepositService } from '../../leases/services/deposit.service';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { User } from '../../users/entities/user.entity';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentMethod } from '../entities/payment-method.enum';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

/** 收款入参 */
export type RecordPaymentInput = {
  amount: number;
  discountAmount?: number;
  method: PaymentMethod;
  note?: string;
  paidAt?: Date | string;
};

/**
 * 校验账单是否允许收款：
 * 已结清/作废/待抄表不可收；退付单（负总额）不能收款只能登记退付；
 * 金额必须大于 0；减免 0~10 元，实收+减免不超过剩余应收
 */
export const assertBillPaymentAllowed = (
  bill: { status: BillStatus; totalAmount: number; paidAmount: number },
  amount: number,
  discountAmount = 0,
): void => {
  if (
    bill.status === BillStatus.PAID ||
    bill.status === BillStatus.VOID ||
    bill.status === BillStatus.WRITTEN_OFF
  )
    throw new BadRequestException('该账单已结清或作废，不能继续收款');
  if (bill.status === BillStatus.PENDING)
    throw new BadRequestException('该账单水电数据待补齐，暂时不能收款');
  if (bill.totalAmount < 0)
    throw new BadRequestException('该账单为退付单，不能收款，请登记退付');
  if (amount <= 0) throw new BadRequestException('收款金额必须大于 0');
  if (discountAmount < 0 || discountAmount > 10)
    throw new BadRequestException('减免金额必须在 0~10 元之间');
  const remaining = subMoney(bill.totalAmount, bill.paidAmount);
  const total = addMoney(amount, discountAmount);
  if (total > remaining)
    throw new BadRequestException(
      `收款金额加减免金额不能超过剩余应收 ¥${remaining.toFixed(2)}`,
    );
};

/** 收款服务：单账单收款、租约级分摊收款、账单总额回写 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leaseQueries: LeaseQueryService,
    private readonly depositService: DepositService,
    private readonly outbox: OutboxPublisher,
  ) {}

  private bills(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Bill);
  }

  private payments(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Payment);
  }

  /** 收款记录列表（按收款时间倒序，含账单/租约/房间/租客与操作人；操作人敏感字段不下发） */
  async list(
    method?: PaymentMethod,
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<Payment>> {
    const result = await paginate(
      this.payments(),
      {
        where: { ...(method ? { method } : {}) },
        relations: {
          bill: { lease: { room: true, tenant: true } },
          recordedBy: true,
        },
        order: { paidAt: 'DESC' },
      },
      page,
      pageSize,
    );
    for (const payment of result.items) {
      if (payment.recordedBy) {
        delete (payment.recordedBy as Partial<User>).passwordHash;
      }
    }
    return result;
  }

  /** 回写账单总额/已收/状态，并联动关联押金的已付金额与状态 */
  async refreshBillTotals(
    billId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
      relations: { items: true, payments: true },
    });
    if (!bill) return;

    const totalAmount = addMoney(...bill.items.map((item) => item.amount));
    const netPaidAmount = addMoney(
      ...bill.payments.map((payment) =>
        addMoney(payment.amount, payment.discountAmount),
      ),
    );
    // 正总额收满结清；负总额（退付单）退付满额结清；零额自动结清
    const settled =
      totalAmount > 0
        ? netPaidAmount >= totalAmount
        : netPaidAmount <= totalAmount;
    const status =
      bill.status === BillStatus.VOID ||
      bill.status === BillStatus.PENDING ||
      bill.status === BillStatus.WRITTEN_OFF
        ? bill.status
        : settled
          ? BillStatus.PAID
          : BillStatus.UNPAID;

    await this.bills(manager).update(bill.id, {
      totalAmount,
      paidAmount: netPaidAmount,
      status,
    });

    // 押金实收同步为 CHARGE 流水（流水是唯一事实源）；已退/已抵扣后不再随账单联动
    const deposit = await this.depositService.findByBillId(bill.id, manager);
    if (
      deposit &&
      (deposit.status === DepositStatus.UNPAID ||
        deposit.status === DepositStatus.PARTIAL ||
        deposit.status === DepositStatus.PAID)
    ) {
      const lastPayment = bill.payments[bill.payments.length - 1];
      await this.depositService.syncChargeFromBill(
        deposit.id,
        netPaidAmount,
        manager,
        lastPayment?.recordedById ?? null,
      );
    }
  }

  /** 单账单收款 */
  async recordBillPayment(
    billId: string,
    userId: string,
    input: RecordPaymentInput,
    manager?: EntityManager,
  ): Promise<Payment> {
    // 无外部事务时自包事务：收款 + 账单回写 + Outbox 事件同事务提交（ADR-002）
    if (!manager) {
      return this.dataSource.transaction((transaction) =>
        this.recordBillPayment(billId, userId, input, transaction),
      );
    }
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    assertBillPaymentAllowed(bill, input.amount, input.discountAmount ?? 0);

    const payment = await this.payments(manager).save(
      this.payments(manager).create({
        billId: bill.id,
        recordedById: userId,
        amount: input.amount,
        discountAmount: input.discountAmount ?? 0,
        method: input.method,
        note: input.note ?? null,
        paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
      }),
    );
    await this.refreshBillTotals(bill.id, manager);
    await this.outbox.record(
      {
        eventType: DomainEventType.PaymentRecorded,
        aggregateType: AggregateType.Payment,
        aggregateId: payment.id,
        payload: { paymentId: payment.id, billId: bill.id },
      },
      manager,
    );
    return payment;
  }

  /** 锁定账单后登记退租结算的实际退付；仅净额为负的结算账单可退付，重复退付受可退额约束。 */
  async recordRefund(
    billId: string,
    userId: string,
    input: { amount: number; method: PaymentMethod },
  ) {
    return this.dataSource.transaction(async (manager) => {
      const bill = await this.bills(manager).findOne({
        where: { id: billId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!bill) throw new NotFoundException('账单不存在');
      if (
        bill.source !== BillSource.SETTLEMENT ||
        bill.totalAmount >= 0 ||
        input.method === PaymentMethod.DEPOSIT_DEDUCT
      ) {
        throw new BadRequestException('仅退租结算账单的净退付额可登记退付');
      }
      if (
        bill.status === BillStatus.VOID ||
        bill.status === BillStatus.WRITTEN_OFF
      ) {
        throw new BadRequestException('账单已作废或核销，不能登记退付');
      }
      // 已登记退付为负数流水，可退付额随之递减
      const available = roundMoney(subMoney(bill.paidAmount, bill.totalAmount));
      const amount = roundMoney(input.amount);
      if (amount <= 0 || amount > available)
        throw new BadRequestException(
          `退付金额不能超过可退付金额 ¥${available.toFixed(2)}`,
        );
      const payment = await this.payments(manager).save(
        this.payments(manager).create({
          billId,
          recordedById: userId,
          amount: -amount,
          discountAmount: 0,
          method: input.method,
          paidAt: new Date(),
          note: '结算退付（实际退付登记）',
        }),
      );
      await this.refreshBillTotals(billId, manager);
      await this.outbox.record(
        {
          eventType: DomainEventType.PaymentRecorded,
          aggregateType: AggregateType.Payment,
          aggregateId: payment.id,
          payload: { paymentId: payment.id, billId },
        },
        manager,
      );
      return payment;
    });
  }

  /** 租约级收款：按账期从旧到新分摊到该租约各未结清账单 */
  async recordLeasePayment(
    leaseId: string,
    userId: string,
    input: RecordPaymentInput,
  ): Promise<Payment[]> {
    const lease = await this.leaseQueries.findById(leaseId);
    if (!lease) throw new NotFoundException('租约不存在');

    const bills = await this.bills().find({
      where: {
        leaseId,
        status: BillStatus.UNPAID,
      },
      order: { billingDate: 'ASC' },
    });

    const paymentAmount = roundMoney(input.amount);
    const discount = roundMoney(input.discountAmount ?? 0);
    if (paymentAmount <= 0) throw new BadRequestException('收款金额必须大于 0');
    if (discount < 0 || discount > 10)
      throw new BadRequestException('减免金额必须在 0~10 元之间');

    const totalRemaining = bills.reduce(
      (sum, bill) =>
        addMoney(sum, Math.max(0, subMoney(bill.totalAmount, bill.paidAmount))),
      0,
    );
    const totalSettlement = addMoney(paymentAmount, discount);
    if (totalSettlement > totalRemaining)
      throw new BadRequestException(
        `收款金额加减免金额不能超过剩余应收 ¥${totalRemaining.toFixed(2)}`,
      );

    // 分摊：实收优先填满旧账单，减免只补最后一笔尾差
    const allocations: Array<{
      billId: string;
      amount: number;
      discount: number;
    }> = [];
    const fullyPaidBillIds: string[] = [];
    let remainingPayment = paymentAmount;
    let remainingDiscount = discount;
    for (const bill of bills) {
      const billRemaining = subMoney(bill.totalAmount, bill.paidAmount);
      if (billRemaining <= 0) {
        // 退付单（负总额）不参与收款分摊，保持 UNPAID 待登记退付
        if (billRemaining === 0 && bill.status !== BillStatus.PAID)
          fullyPaidBillIds.push(bill.id);
        continue;
      }
      if (remainingPayment <= 0 && remainingDiscount <= 0) continue;

      let applyAmount = 0;
      let applyDiscount = 0;
      if (remainingPayment > 0) {
        applyAmount = roundMoney(Math.min(remainingPayment, billRemaining));
        remainingPayment = subMoney(remainingPayment, applyAmount);
        const afterPayment = subMoney(billRemaining, applyAmount);
        if (remainingDiscount > 0 && afterPayment > 0) {
          applyDiscount = roundMoney(Math.min(remainingDiscount, afterPayment));
          remainingDiscount = subMoney(remainingDiscount, applyDiscount);
        }
      } else {
        applyDiscount = roundMoney(Math.min(remainingDiscount, billRemaining));
        remainingDiscount = subMoney(remainingDiscount, applyDiscount);
      }
      if (applyAmount > 0 || applyDiscount > 0) {
        allocations.push({
          billId: bill.id,
          amount: applyAmount,
          discount: applyDiscount,
        });
      }
    }

    return this.dataSource.transaction(async (manager) => {
      const created: Payment[] = [];
      for (const allocation of allocations) {
        const payment = await this.payments(manager).save(
          this.payments(manager).create({
            billId: allocation.billId,
            recordedById: userId,
            amount: allocation.amount,
            discountAmount: allocation.discount,
            method: input.method,
            note: input.note ?? null,
            paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
          }),
        );
        created.push(payment);
        await this.refreshBillTotals(allocation.billId, manager);
        await this.outbox.record(
          {
            eventType: DomainEventType.PaymentRecorded,
            aggregateType: AggregateType.Payment,
            aggregateId: payment.id,
            payload: { paymentId: payment.id, billId: allocation.billId },
          },
          manager,
        );
      }
      // 修正剩余应收为 0 但状态未结清的账单
      for (const billId of fullyPaidBillIds) {
        const bill = await this.bills(manager).findOne({
          where: { id: billId },
        });
        if (bill && bill.status !== BillStatus.PAID) {
          await this.bills(manager).update(billId, {
            paidAmount: bill.totalAmount,
            status: BillStatus.PAID,
          });
        }
      }
      return created;
    });
  }
}
