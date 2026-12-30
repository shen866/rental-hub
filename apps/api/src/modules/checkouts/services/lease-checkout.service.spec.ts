import { BadRequestException } from '@nestjs/common';
import { BillSource } from '../../bills/entities/bill.entity';
import { DepositType } from '../../deposit-accounts/entities/deposit.entity';
import { LeaseStatus } from '../../leases/entities/lease.entity';
import { CheckoutStatus } from '../../inspections/entities/checkout.entity';
import { SettlementStatus } from '../entities/settlement.entity';
import { LeaseCheckoutService } from './lease-checkout.service';
import { TerminationReason } from '../../../shared/termination-reason.enum';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import {
  CheckoutTestHarness,
  buildLease,
  createCheckoutTestHarness,
  emptyRentResult,
  utc,
} from '../testing/checkout-test-harness';

describe('LeaseCheckoutService（租客侧退租结算编排）', () => {
  let harness: CheckoutTestHarness;
  let service: LeaseCheckoutService;

  beforeEach(async () => {
    harness = await createCheckoutTestHarness();
    service = harness.services.leaseCheckout;
    harness.repos.lease.findOne.mockResolvedValue({ id: 'l1' });
  });

  /** 用测试事务执行结算，将需要人工处理的返回值转为异常供断言。 */
  async function settleInTransaction(
    leaseId: string,
    input: Parameters<LeaseCheckoutService['terminateInTransaction']>[1],
    operatorId: string,
  ) {
    const result = await service.terminateInTransaction(
      leaseId,
      input,
      operatorId,
      harness.manager,
    );
    if (result instanceof Error) throw result;
    return result;
  }

  describe('terminateInTransaction（退租轧差结算编排）', () => {
    it('完整结算：租金/水电/押金/定损分别生成账单并抵扣，快照与状态置终', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(buildLease());
      harness.rentSettlement.buildSettlementItems.mockResolvedValue(
        emptyRentResult({
          rentItems: [
            {
              category: 'RENT',
              name: '按完整月结算调整',
              amount: -500,
            },
          ],
          utilityItems: [
            { category: 'UTILITY', name: '水费（尾期实算）', amount: 100 },
          ],
          rentAdjustmentAmount: -500,
          utilityAmount: 100,
        }),
      );
      harness.depositService.findByLeaseId.mockResolvedValue([
        {
          id: 'd1',
          leaseId: 'l1',
          type: DepositType.ROOM,
          amount: 1000,
          paidAmount: 1000,
          status: 'PAID',
          billId: 'db1',
        },
      ]);
      // voidDepositBillIfOpen 的押金账单查询：已结清不作废
      harness.repos.bill.findOne.mockResolvedValue({
        id: 'db1',
        status: 'PAID',
      });
      harness.repos.bill.find.mockResolvedValue([
        { id: 'pb1', totalAmount: 1200, paidAmount: 1200 },
      ]);

      const result = await settleInTransaction(
        'l1',
        {
          terminateDate: '2025-03-15',
          terminationReason: TerminationReason.MUTUAL,
          damageDeduction: 100,
          inspectionNote: '墙面污损',
          refundMethod: PaymentMethod.BANK_TRANSFER,
        },
        'u1',
      );

      // 提前退租（退租日早于结束日）
      expect(result.isEarly).toBe(true);
      // 结算账单：租金调整 -500 + 水电 100 + 应退押金 -1000 + 定损 100 = -1300
      expect(harness.repos.bill.save).toHaveBeenCalledWith(
        expect.objectContaining({
          leaseId: 'l1',
          source: BillSource.SETTLEMENT,
          billingDate: utc('2025-03-15'),
          dueDate: utc('2025-03-15'),
        }),
      );
      const items = harness.repos.bill.save.mock.calls.map(([bill]) => ({
        ...bill,
        amount: bill.totalAmount,
      })) as Array<{
        name: string;
        amount: number;
      }>;
      expect(items.map((item) => [item.name, item.amount])).toEqual([
        ['按完整月结算调整', -500],
        ['水费（尾期实算）', 100],
        ['应退押金（房租押金）', -1000],
        ['损坏扣款（验收定损）', 100],
      ]);
      expect(result.settlementNetAmount).toBe(-1300);
      // 押金全额通过 DepositService 记 REFUND 流水并关联验收单
      expect(harness.depositService.refundForCheckout).toHaveBeenCalledWith(
        expect.objectContaining({
          depositId: 'd1',
          leaseId: 'l1',
          amount: 1000,
          checkoutId: expect.any(String),
        }),
        expect.anything(),
      );
      // 周期账单与本次结算均已结清，不再保留挂账金额
      expect(harness.repos.settlement.save).toHaveBeenCalledWith(
        expect.objectContaining({
          checkoutId: expect.any(String),
          settlementNetAmount: -1300,
          unpaidAmount: 0,
          outstandingAmount: 0,
          depositAppliedAmount: 0,
          depositReturnedAmount: 1000,
          damageAmount: 100,
          status: SettlementStatus.SETTLED,
        }),
      );
      // 验收单 → SETTLED 并记录结算账单
      expect(harness.repos.checkout.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: CheckoutStatus.INSPECTED }),
        expect.objectContaining({
          status: CheckoutStatus.SETTLED,
        }),
      );
      expect(harness.repos.room.update).toHaveBeenCalledWith(
        {
          id: 'r1',
          status: expect.objectContaining({
            value: expect.arrayContaining(['PENDING_MOVE_OUT', 'OCCUPIED']),
          }),
        },
        expect.objectContaining({ status: 'VACANT' }),
      );
      expect(harness.repos.lease.update).toHaveBeenCalledWith(
        { id: 'l1', occupiesRoom: true, legacyStage: expect.anything() },
        {
          status: 'TERMINATED',
          terminatedAt: expect.any(Date),
        },
      );
      expect(result.unpaidPeriodicAmount).toBe(0);
    });

    it('无任何结算条目时不建结算账单', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(buildLease());

      const result = await settleInTransaction(
        'l1',
        { terminateDate: '2025-07-01' },
        'u1',
      );

      expect(harness.repos.bill.save).not.toHaveBeenCalled();
      expect(result.settlementBillIds).toEqual([]);
      expect(result.settlementNetAmount).toBe(0);
      expect(harness.repos.checkout.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: CheckoutStatus.INSPECTED }),
        expect.objectContaining({ status: CheckoutStatus.SETTLED }),
      );
    });

    it('到期后退租（退租日晚于结束日）isEarly=false', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(buildLease());

      const result = await settleInTransaction(
        'l1',
        { terminateDate: '2025-07-01' },
        'u1',
      );
      expect(result.isEarly).toBe(false);
    });

    it('自动续租的不定期租约（endDate 为 null）退租不构成违约 isEarly=false', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(
        buildLease({ endDate: null }),
      );

      const result = await settleInTransaction(
        'l1',
        { terminateDate: '2026-03-01' },
        'u1',
      );
      expect(result.isEarly).toBe(false);
    });

    it('提前退租缺少发起方式时拒绝，不创建结算', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(buildLease());
      await expect(
        settleInTransaction('l1', { terminateDate: '2025-03-15' }, 'u1'),
      ).rejects.toThrow('提前退租请选择退租发起方式');
      expect(harness.repos.checkout.save).not.toHaveBeenCalled();
    });

    it('即使当前显示不定期，原约内由经营方提前解约仍赔房租押金并保存日期快照', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(
        buildLease({
          endDate: null,
          originalEndDate: utc('2025-03-01'),
          signedEndDate: utc('2025-06-30'),
        }),
      );
      const result = await settleInTransaction(
        'l1',
        {
          terminateDate: '2025-03-15',
          terminationReason: TerminationReason.LANDLORD,
          refundMethod: PaymentMethod.BANK_TRANSFER,
        },
        'u1',
      );
      expect(result).toMatchObject({
        isEarly: true,
        landlordCompensationAmount: 3000,
      });
      expect(harness.repos.settlement.save).toHaveBeenCalledWith(
        expect.objectContaining({
          signedEndDate: utc('2025-06-30'),
          liabilityEndDate: utc('2025-06-30'),
          landlordCompensationAmount: 3000,
        }),
      );
    });

    it.each([
      [TerminationReason.TENANT, '2025-03-15', utc('2025-06-30'), 3000, 0],
      [TerminationReason.LANDLORD, '2025-03-15', utc('2025-06-30'), 0, 3000],
      [TerminationReason.MUTUAL, '2025-03-15', utc('2025-06-30'), 0, 0],
      ...Object.values(TerminationReason).flatMap((reason) => [
        [reason, '2025-06-30', utc('2025-06-30'), 0, 0] as const,
        [reason, '2025-07-01', utc('2025-06-30'), 0, 0] as const,
        [reason, '2025-07-01', null, 0, 0] as const,
      ]),
    ] as const)(
      '责任与金额：%s，退租日 %s，结束日 %s',
      async (reason, date, endDate, penalty, compensation) => {
        harness.repos.lease.findOneByOrFail.mockResolvedValue(
          buildLease({ endDate }),
        );
        const result = await settleInTransaction(
          'l1',
          {
            terminateDate: date,
            terminationReason: reason,
            paymentAmount: penalty > 0 ? penalty : undefined,
            paymentMethod: penalty > 0 ? PaymentMethod.CASH : undefined,
            refundMethod: PaymentMethod.BANK_TRANSFER,
          },
          'u1',
        );
        expect(result).toMatchObject({
          tenantPenaltyAmount: penalty,
          landlordCompensationAmount: compensation,
        });
        expect(harness.repos.settlement.save).toHaveBeenCalledWith(
          expect.objectContaining({
            terminationReason: reason,
            tenantPenaltyAmount: penalty,
            landlordCompensationAmount: compensation,
          }),
        );
        const items = harness.repos.bill.save.mock.calls.map(([bill]) => ({
          ...bill,
          amount: bill.totalAmount,
        })) as Array<{
          name: string;
          amount: number;
        }>;
        expect(
          items
            .filter((item) => item.name.includes('违约金'))
            .map((item) => item.amount),
        ).toEqual(penalty ? [penalty] : []);
        expect(
          items
            .filter((item) => item.name.includes('赔偿'))
            .map((item) => item.amount),
        ).toEqual(compensation ? [-compensation] : []);
      },
    );

    it('合同押金为零时单方提前退租违约金为零', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(
        buildLease({ depositAmount: 0 }),
      );
      const result = await settleInTransaction(
        'l1',
        {
          terminateDate: '2025-03-15',
          terminationReason: TerminationReason.TENANT,
        },
        'u1',
      );
      expect(result.tenantPenaltyAmount).toBe(0);
    });

    it('非生效租约不可退租', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(
        buildLease({ status: LeaseStatus.TERMINATED }),
      );
      await expect(settleInTransaction('l1', {}, 'u1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('退租意向与现场结算', () => {
    const plan = {
      terminateDate: '2025-06-15',
      terminationReason: TerminationReason.MUTUAL,
    };

    it('发起和取消退租同步房态，验收及账单留到结算时创建', async () => {
      harness.repos.lease.findOneByOrFail
        .mockResolvedValueOnce(buildLease())
        .mockResolvedValueOnce(buildLease({ checkoutPlan: plan }));
      await expect(
        harness.services.plans.scheduleCheckout('l1', plan),
      ).resolves.toEqual(plan);
      await harness.services.plans.cancelCheckout('l1');

      expect(harness.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO lease_checkout_plans'),
        ['l1', plan.terminateDate, plan.terminationReason, null],
      );
      expect(harness.query).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM lease_checkout_plans'),
        ['l1'],
      );
      expect(harness.repos.checkout.create).not.toHaveBeenCalled();
      expect(harness.repos.bill.save).not.toHaveBeenCalled();
      expect(harness.repos.room.update.mock.calls).toEqual([
        [
          expect.objectContaining({ id: 'r1' }),
          { status: 'PENDING_MOVE_OUT', handoverOn: null },
        ],
        [
          expect.objectContaining({ id: 'r1' }),
          { status: 'OCCUPIED', handoverOn: null },
        ],
      ]);
    });

    it('已有计划禁止重复发起，且不可提前结算', async () => {
      const future = { ...plan, terminateDate: '2099-01-01' };
      harness.repos.lease.findOneByOrFail.mockResolvedValue(
        buildLease({ checkoutPlan: future }),
      );
      await expect(
        harness.services.plans.scheduleCheckout('l1', plan),
      ).rejects.toThrow('已登记退租');
      await expect(service.settleCheckoutPlan('l1', {}, 'u1')).rejects.toThrow(
        '尚未到约定退租日',
      );
      expect(harness.repos.checkout.create).not.toHaveBeenCalled();
    });

    it('结算时使用计划的日期和责任，提交验收单并清除计划', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(
        buildLease({ checkoutPlan: plan }),
      );
      const result = await service.settleCheckoutPlan(
        'l1',
        { inspectionNote: '验收完成' },
        'u1',
      );

      expect(result.terminationReason).toBe(TerminationReason.MUTUAL);
      expect(harness.repos.checkout.create).toHaveBeenCalledWith(
        expect.objectContaining({
          terminateDate: utc(plan.terminateDate),
          inspectionNote: '验收完成',
        }),
      );
      expect(harness.repos.checkout.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: CheckoutStatus.INSPECTED }),
        expect.objectContaining({ status: CheckoutStatus.SETTLED }),
      );
      expect(harness.repos.lease.update).toHaveBeenCalledWith(
        { id: 'l1', occupiesRoom: true, legacyStage: expect.anything() },
        expect.objectContaining({
          status: LeaseStatus.TERMINATED,
        }),
      );
    });

    it('已终止租约无法取消退租', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(
        buildLease({ status: LeaseStatus.TERMINATED }),
      );
      await expect(harness.services.plans.cancelCheckout('l1')).rejects.toThrow(
        BadRequestException,
      );
      expect(harness.repos.lease.update).not.toHaveBeenCalled();
    });

    it('历史周期账单未结清时禁止挂账退租', async () => {
      harness.repos.lease.findOneByOrFail.mockResolvedValue(buildLease());
      harness.repos.bill.find.mockResolvedValue([
        { id: 'unpaid', totalAmount: 1200, paidAmount: 300 },
      ]);
      await expect(
        settleInTransaction('l1', { terminateDate: '2025-07-01' }, 'u1'),
      ).rejects.toThrow('仍有周期账单未结清 ¥900.00，请先现场收讫');
      expect(harness.repos.room.update).not.toHaveBeenCalled();
    });
  });
});
