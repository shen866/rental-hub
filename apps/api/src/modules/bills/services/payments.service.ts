import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { paginate } from '../../../common/utils/paginate';
import {
  addMoney,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import {
  allocateOldestFirst,
  assertPaymentWithinRemaining,
  hidePasswordHash,
  resolveSettlementStatus,
} from '../../../common/utils/settlement.util';
import { DepositStatus } from '../../leases/entities/deposit.entity';
import { DepositService } from '../../leases/services/deposit.service';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { Bill, BillStatus } from '../entities/bill.entity';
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
 * 已结清/作废/待抄表不可收；金额、减免与剩余应收的数值校验走应收侧通用规则
 */
export const assertBillPaymentAllowed = (
  bill: { status: BillStatus; totalAmount: number; paidAmount: number },
  amount: number,
  discountAmount = 0,
): void => {
  if (bill.status === BillStatus.PAID || bill.status === BillStatus.VOID)
    throw new BadRequestException('该账单已结清或作废，不能继续收款');
  if (bill.status === BillStatus.PENDING)
    throw new BadRequestException('该账单水电数据待补齐，暂时不能收款');
  assertPaymentWithinRemaining(
    amount,
    discountAmount,
    subMoney(bill.totalAmount, bill.paidAmount),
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
      hidePasswordHash(payment.recordedBy);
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
    const status = resolveSettlementStatus(bill.status, {
      frozenStatuses: [
        BillStatus.VOID,
        BillStatus.PENDING,
        BillStatus.WRITTEN_OFF,
      ] as const,
      totalAmount,
      paidAmount: netPaidAmount,
      paidStatus: BillStatus.PAID,
      unpaidStatus: BillStatus.UNPAID,
    });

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
      // relations 未保证顺序，按付款时间取最新一笔作为押金流水的操作人来源
      const lastPayment = [...bill.payments].sort(
        (a, b) =>
          new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime() ||
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )[0];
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
        status: Not(In([BillStatus.VOID, BillStatus.PENDING])),
      },
      order: { billingDate: 'ASC' },
    });

    const paymentAmount = roundMoney(input.amount);
    const discount = roundMoney(input.discountAmount ?? 0);
    const totalRemaining = bills.reduce(
      (sum, bill) => addMoney(sum, subMoney(bill.totalAmount, bill.paidAmount)),
      0,
    );
    assertPaymentWithinRemaining(paymentAmount, discount, totalRemaining);

    // 分摊：实收优先填满旧账单，减免只补尾差（共享算法，与应付侧分摊同源）
    const { allocations, settledTargetIds } = allocateOldestFirst(
      bills.map((bill) => ({
        id: bill.id,
        remaining: subMoney(bill.totalAmount, bill.paidAmount),
      })),
      paymentAmount,
      discount,
    );
    // 修正剩余应收为 0 但状态未结清的账单
    const fullyPaidBillIds = bills
      .filter(
        (bill) =>
          settledTargetIds.includes(bill.id) && bill.status !== BillStatus.PAID,
      )
      .map((bill) => bill.id);

    return this.dataSource.transaction(async (manager) => {
      const created: Payment[] = [];
      for (const allocation of allocations) {
        const payment = await this.payments(manager).save(
          this.payments(manager).create({
            billId: allocation.targetId,
            recordedById: userId,
            amount: allocation.amount,
            discountAmount: allocation.discount,
            method: input.method,
            note: input.note ?? null,
            paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
          }),
        );
        created.push(payment);
        await this.refreshBillTotals(allocation.targetId, manager);
        await this.outbox.record(
          {
            eventType: DomainEventType.PaymentRecorded,
            aggregateType: AggregateType.Payment,
            aggregateId: payment.id,
            payload: { paymentId: payment.id, billId: allocation.targetId },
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
