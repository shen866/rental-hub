import { BadRequestException } from '@nestjs/common';
import { BillSource } from '../../bills/entities/bill.entity';
import { DepositType } from '../../leases/entities/deposit.entity';
import { LeaseStatus } from '../../leases/entities/lease.entity';
import { CheckoutStatus } from '../entities/checkout.entity';
import { SettlementStatus } from '../entities/settlement.entity';
import { LeaseCheckoutService } from './lease-checkout.service';
import { TerminationReason } from '../termination-reason.enum';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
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

  /**
   * 一次性退租（非 initiateOnly），收窄出完整结算结果类型；
   * 两阶段流程（initiateOnly + settleCheckout）见 describe('两阶段流程')
   */
  async function terminateFully(
    leaseId: string,
    dto: Parameters<LeaseCheckoutService['terminateLease']>[1],
    userId = 'u1',
  ) {
    const result = await service.terminateLease(leaseId, dto, userId);
    if (!('settlementId' in result)) throw new Error('预期一次性退租完成结算');
    return result;
  }

  async function settleCheckout(
    checkoutId: string,
    dto: Parameters<LeaseCheckoutService['settleCheckout']>[2],
    userId = 'u1',
  ) {
    const result = await service.settleCheckout(checkoutId, userId, dto);
    if (!('settlementId' in result))
      throw new Error('预期 settleCheckout 返回结算结果');
    return result;
  }

  beforeEach(async () => {
    harness = await createCheckoutTestHarness();
    service = harness.services.leaseCheckout;
  });

  describe('terminateLease（退租轧差结算编排）', () => {
    it('完整结算：租金/水电/押金/定损分别生成账单并抵扣，快照与状态置终', async () => {
      harness.repos.lease.findOne.mockResolvedValue(buildLease());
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

      const result = await terminateFully(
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
          leaseId: 'l1',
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
          settlementBillIds: expect.any(Array),
        }),
      );
      expect(harness.repos.room.update).toHaveBeenCalledWith(
        { id: 'r1', status: 'OCCUPIED' },
        expect.objectContaining({ status: 'VACANT' }),
      );
      expect(harness.repos.lease.update).toHaveBeenCalledWith(
        { id: 'l1', status: expect.anything() },
        {
          status: 'TERMINATED_EARLY',
          terminatedAt: expect.any(Date),
        },
      );
      expect(result.unpaidPeriodicAmount).toBe(0);
    });

    it('无任何结算条目时不建结算账单', async () => {
      harness.repos.lease.findOne.mockResolvedValue(buildLease());

      const result = await terminateFully(
        'l1',
        { terminateDate: '2025-07-01' },
        'u1',
      );

      expect(harness.repos.bill.save).not.toHaveBeenCalled();
      expect(result.settlementBillIds).toEqual([]);
      expect(result.settlementNetAmount).toBe(0);
      expect(harness.repos.checkout.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: CheckoutStatus.INSPECTED }),
        expect.objectContaining({ settlementBillIds: [] }),
      );
    });

    it('到期后退租（退租日晚于结束日）isEarly=false', async () => {
      harness.repos.lease.findOne.mockResolvedValue(buildLease());

      const result = await terminateFully(
        'l1',
        { terminateDate: '2025-07-01' },
        'u1',
      );
      expect(result.isEarly).toBe(false);
    });

    it('自动续租的不定期租约（endDate 为 null）退租不构成违约 isEarly=false', async () => {
      harness.repos.lease.findOne.mockResolvedValue(
        buildLease({ endDate: null }),
      );

      const result = await terminateFully(
        'l1',
        { terminateDate: '2026-03-01' },
        'u1',
      );
      expect(result.isEarly).toBe(false);
    });

    it('提前退租缺少发起方式时拒绝，不创建结算', async () => {
      harness.repos.lease.findOne.mockResolvedValue(buildLease());
      await expect(
        service.terminateLease('l1', { terminateDate: '2025-03-15' }, 'u1'),
      ).rejects.toThrow('提前退租请选择退租发起方式');
      expect(harness.repos.checkout.save).not.toHaveBeenCalled();
    });

    it('即使当前显示不定期，原约内由经营方提前解约仍赔房租押金并保存日期快照', async () => {
      harness.repos.lease.findOne.mockResolvedValue(
        buildLease({
          endDate: null,
          originalEndDate: utc('2025-03-01'),
          signedEndDate: utc('2025-06-30'),
        }),
      );
      const result = await terminateFully(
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
        harness.repos.lease.findOne.mockResolvedValue(buildLease({ endDate }));
        const result = await terminateFully(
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
      harness.repos.lease.findOne.mockResolvedValue(
        buildLease({ depositAmount: 0 }),
      );
      const result = await terminateFully(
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
      harness.repos.lease.findOne.mockResolvedValue(
        buildLease({ status: LeaseStatus.DRAFT }),
      );
      await expect(service.terminateLease('l1', {}, 'u1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('两阶段流程（initiateOnly 发起退租 + settleCheckout 办理结算）', () => {
    it('initiateOnly：租约进入退租中（停止自动出账），生成待结算验收单；不终止租约、不释放房间', async () => {
      harness.repos.lease.findOne.mockResolvedValue(buildLease());

      const result = await service.terminateLease(
        'l1',
        {
          initiateOnly: true,
          terminationReason: TerminationReason.TENANT,
          terminateDate: '2025-06-15',
        },
        'u1',
      );

      expect(result).toEqual({
        leaseId: 'l1',
        checkoutId: expect.any(String),
        isEarly: true,
        signedEndDate: utc('2025-06-30'),
        liabilityEndDate: utc('2025-06-30'),
        terminationReason: TerminationReason.TENANT,
      });
      // 验收单：待结算，发起方式落库供结算时计算违约金
      expect(harness.repos.checkout.create).toHaveBeenCalledWith(
        expect.objectContaining({
          leaseId: 'l1',
          status: CheckoutStatus.INSPECTED,
          terminationReason: TerminationReason.TENANT,
          terminateDate: utc('2025-06-15'),
        }),
      );
      // 租约进入退租中（由退租流程接管），房间保持占用；无结算账单/快照
      expect(harness.repos.lease.update).toHaveBeenCalledWith(
        { id: 'l1', status: expect.anything() },
        {
          status: LeaseStatus.TERMINATING,
        },
      );
      expect(harness.repos.room.update).not.toHaveBeenCalled();
      expect(harness.repos.bill.save).not.toHaveBeenCalled();
      expect(harness.repos.settlement.save).not.toHaveBeenCalled();
      expect(harness.repos.checkout.update).not.toHaveBeenCalled();
    });

    it('已有待结算验收单时禁止重复发起退租', async () => {
      harness.repos.lease.findOne.mockResolvedValue(buildLease());
      harness.repos.checkout.findOne.mockResolvedValue({
        id: 'c-pending',
        leaseId: 'l1',
        status: CheckoutStatus.INSPECTED,
      });

      await expect(
        service.terminateLease(
          'l1',
          { initiateOnly: true, terminationReason: TerminationReason.MUTUAL },
          'u1',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(harness.repos.checkout.create).not.toHaveBeenCalled();
    });

    it('settleCheckout：录入定损/终表读数，生成轧差账单与快照，验收单置 SETTLED', async () => {
      harness.repos.checkout.findOne.mockResolvedValueOnce({
        id: 'c9',
        leaseId: 'l1',
        status: CheckoutStatus.INSPECTED,
        terminateDate: utc('2025-06-15'),
        terminationReason: TerminationReason.MUTUAL,
      });
      harness.repos.lease.findOne.mockResolvedValue(buildLease());
      harness.rentSettlement.buildSettlementItems.mockResolvedValue(
        emptyRentResult({
          rentItems: [
            {
              category: 'RENT',
              name: '按完整月结算调整',
              amount: -500,
              periodStart: utc('2025-06-01'),
              periodEnd: utc('2025-06-15'),
            },
          ],
          utilityItems: [
            {
              category: 'UTILITY',
              name: '水费（尾期实算）',
              amount: 100,
              periodStart: utc('2025-06-01'),
              periodEnd: utc('2025-06-15'),
            },
          ],
          rentAdjustmentAmount: -500,
          utilityAmount: 100,
        }),
      );
      harness.depositService.findByLeaseId.mockResolvedValue([]);

      const result = await settleCheckout('c9', {
        inspectionNote: '墙面破损',
        damageDeduction: 100,
        finalWaterReading: 130,
        refundMethod: PaymentMethod.BANK_TRANSFER,
      });

      // 结算时录入验收与终表事实
      expect(harness.repos.checkout.update).toHaveBeenCalledWith(
        'c9',
        expect.objectContaining({
          inspectionNote: '墙面破损',
          damageDeduction: 100,
          finalWaterReading: 130,
        }),
      );
      // 轧差账单与快照：发起方式取自验收单落库值
      expect(harness.repos.bill.save).toHaveBeenCalled();
      expect(harness.repos.settlement.save).toHaveBeenCalledWith(
        expect.objectContaining({
          settlementNetAmount: -300,
          damageAmount: 100,
          terminationReason: TerminationReason.MUTUAL,
          status: SettlementStatus.SETTLED,
        }),
      );
      expect(harness.repos.checkout.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'c9', status: CheckoutStatus.INSPECTED }),
        expect.objectContaining({
          status: CheckoutStatus.SETTLED,
          settlementBillIds: expect.any(Array),
        }),
      );
      // 结算完成时才终止租约、释放房间
      expect(harness.repos.lease.update).toHaveBeenCalledWith(
        { id: 'l1', status: expect.anything() },
        {
          status: 'TERMINATED_EARLY',
          terminatedAt: expect.any(Date),
        },
      );
      expect(harness.repos.room.update).toHaveBeenCalledWith(
        { id: 'r1', status: 'OCCUPIED' },
        expect.objectContaining({ status: 'VACANT' }),
      );
      expect(result.settlementNetAmount).toBe(-300);
      expect(result.terminationReason).toBe(TerminationReason.MUTUAL);
    });

    it('settleCheckout：仅租客侧待结算验收单可办理', async () => {
      // 已结算不可重复办理
      harness.repos.checkout.findOne.mockResolvedValueOnce({
        id: 'c1',
        leaseId: 'l1',
        status: CheckoutStatus.SETTLED,
      });
      await expect(service.settleCheckout('c1', 'u1', {})).rejects.toThrow(
        BadRequestException,
      );

      // 房东侧在退房时一步完成，无办理入口
      harness.repos.checkout.findOne.mockResolvedValueOnce({
        id: 'c2',
        masterLeaseId: 'ml1',
        status: CheckoutStatus.INSPECTED,
      });
      await expect(service.settleCheckout('c2', 'u1', {})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('历史周期账单未结清时禁止挂账退租', async () => {
      harness.repos.lease.findOne.mockResolvedValue(buildLease());
      harness.repos.bill.find.mockResolvedValue([
        { id: 'unpaid', totalAmount: 1200, paidAmount: 300 },
      ]);
      await expect(
        terminateFully('l1', { terminateDate: '2025-07-01' }),
      ).rejects.toThrow('仍有周期账单未结清 ¥900.00，请先现场收讫');
      expect(harness.repos.room.update).not.toHaveBeenCalled();
    });
  });
});
