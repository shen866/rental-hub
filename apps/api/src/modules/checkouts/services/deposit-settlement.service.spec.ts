import { BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory } from '../../bills/entities/bill-item.entity';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import {
  DepositStatus,
  DepositType,
} from '../../leases/entities/deposit.entity';
import { DepositTransactionType } from '../../leases/entities/deposit-transaction.entity';
import { DepositSettlementService } from './deposit-settlement.service';
import {
  CheckoutTestHarness,
  buildLease,
  createCheckoutTestHarness,
  utc,
} from '../testing/checkout-test-harness';

describe('DepositSettlementService（结算中的押金处理）', () => {
  let harness: CheckoutTestHarness;
  let service: DepositSettlementService;

  beforeEach(async () => {
    harness = await createCheckoutTestHarness();
    service = harness.services.depositSettlement;
  });

  it('已收押金：同步账单实收、全额记 REFUND 负项并发布 DepositSettled', async () => {
    harness.depositService.findByLeaseId.mockResolvedValue([
      {
        id: 'd1',
        leaseId: 'l1',
        type: DepositType.ROOM,
        amount: 1000,
        paidAmount: 1000,
        status: DepositStatus.PAID,
        billId: 'db1',
      },
    ]);
    // 押金账单已结清，不应再作废
    harness.repos.bill.findOne.mockResolvedValue({
      id: 'db1',
      status: BillStatus.PAID,
    });

    const result = await service.settleDeposits(
      buildLease(),
      PaymentMethod.CASH,
      'c1',
      'u1',
      utc('2025-07-01'),
      harness.manager,
    );

    expect(harness.depositService.syncChargeFromBill).toHaveBeenCalledWith(
      'd1',
      1000,
      harness.manager,
      'u1',
    );
    expect(harness.depositService.recordTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        depositId: 'd1',
        type: DepositTransactionType.REFUND,
        amount: 1000,
        method: PaymentMethod.CASH,
        operatorId: 'u1',
        checkoutId: 'c1',
      }),
      harness.manager,
    );
    expect(harness.outbox.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: DomainEventType.DepositSettled,
        aggregateType: AggregateType.Deposit,
        aggregateId: 'd1',
        payload: { depositId: 'd1', leaseId: 'l1' },
      }),
      harness.manager,
    );
    expect(result).toEqual({
      items: [
        {
          category: BillCategory.DEPOSIT,
          name: '应退押金（房租押金）',
          amount: -1000,
          periodStart: utc('2025-07-01'),
          periodEnd: utc('2025-07-01'),
        },
      ],
      refundedAmount: 1000,
    });
    expect(harness.repos.billItem.update).not.toHaveBeenCalled();
    expect(harness.repos.bill.update).not.toHaveBeenCalled();
  });

  it('未收押金的独立押金账单整单作废，押金记录删除且不产生退付条目', async () => {
    harness.depositService.findByLeaseId.mockResolvedValue([
      {
        id: 'd1',
        leaseId: 'l1',
        type: DepositType.ROOM,
        amount: 1000,
        paidAmount: 0,
        status: DepositStatus.UNPAID,
        billId: 'db1',
      },
    ]);
    harness.repos.bill.findOne.mockResolvedValue({
      id: 'db1',
      status: BillStatus.UNPAID,
      source: BillSource.DEPOSIT,
    });

    const result = await service.settleDeposits(
      buildLease(),
      PaymentMethod.CASH,
      'c1',
      'u1',
      utc('2025-07-01'),
      harness.manager,
    );

    expect(harness.repos.billItem.update).toHaveBeenCalledWith(
      { billId: 'db1' },
      { amount: 0 },
    );
    expect(harness.repos.bill.update).toHaveBeenCalledWith('db1', {
      status: BillStatus.VOID,
      totalAmount: 0,
    });
    expect(harness.depositService.remove).toHaveBeenCalledWith(
      'd1',
      harness.manager,
    );
    expect(harness.depositService.recordTransaction).not.toHaveBeenCalled();
    expect(result).toEqual({ items: [], refundedAmount: 0 });
  });

  it('首期合并账单：未收押金条目收敛为零并重算账单，不整单作废', async () => {
    harness.depositService.findByLeaseId.mockResolvedValue([
      {
        id: 'd1',
        leaseId: 'l1',
        type: DepositType.ROOM,
        amount: 1000,
        paidAmount: 0,
        status: DepositStatus.UNPAID,
        billId: 'pb1',
        itemId: 'i-deposit',
      },
    ]);
    harness.repos.bill.findOne.mockResolvedValue({
      id: 'pb1',
      status: BillStatus.UNPAID,
      source: BillSource.PERIODIC,
      openingPaidAmount: 0,
      items: [
        { id: 'i-rent', category: BillCategory.RENT, amount: 3000 },
        { id: 'i-deposit', category: BillCategory.DEPOSIT, amount: 1000 },
      ],
      payments: [],
    });

    await service.settleDeposits(
      buildLease(),
      PaymentMethod.CASH,
      'c1',
      'u1',
      utc('2025-07-01'),
      harness.manager,
    );

    // 仅押金条目清零，租金条目保留；重算账单总额状态
    expect(harness.repos.billItem.update).toHaveBeenCalledWith('i-deposit', {
      amount: 0,
    });
    expect(harness.repos.billItem.update).not.toHaveBeenCalledWith(
      { billId: 'pb1' },
      { amount: 0 },
    );
    expect(harness.repos.bill.update).not.toHaveBeenCalledWith(
      'pb1',
      expect.objectContaining({ status: BillStatus.VOID }),
    );
    expect(harness.paymentsService.refreshBillTotals).toHaveBeenCalledWith(
      'pb1',
      harness.manager,
    );
    expect(harness.depositService.remove).toHaveBeenCalledWith(
      'd1',
      harness.manager,
    );
  });
});
