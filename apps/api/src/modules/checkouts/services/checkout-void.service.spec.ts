import { BadRequestException } from '@nestjs/common';
import { DepositTransactionType } from '../../leases/entities/deposit-transaction.entity';
import { LeaseStatus } from '../../leases/entities/lease.entity';
import { MasterLeaseStatus } from '../../master-leases/entities/master-lease.entity';
import { CheckoutStatus } from '../entities/checkout.entity';
import { SettlementStatus } from '../entities/settlement.entity';
import { CheckoutVoidService } from './checkout-void.service';
import { CHECKOUT_ALL_ACCESS } from './checkout-access';
import {
  CheckoutTestHarness,
  buildLease,
  createCheckoutTestHarness,
  utc,
} from '../testing/checkout-test-harness';

describe('CheckoutVoidService（结算作废与状态回退）', () => {
  let harness: CheckoutTestHarness;
  let service: CheckoutVoidService;

  beforeEach(async () => {
    harness = await createCheckoutTestHarness();
    service = harness.services.voids;
  });

  it('租客侧：settlement 置 VOID 留痕、结算账单作废、押金流水负冲、租约/房间回退', async () => {
    harness.repos.checkout.findOne
      .mockResolvedValueOnce({
        id: 'c1',
        leaseId: 'l1',
        status: CheckoutStatus.SETTLED,
        settlementBillId: 'tail1',
      })
      .mockResolvedValueOnce({ id: 'c1', leaseId: 'l1' });
    harness.repos.bill.findOne.mockResolvedValue({
      id: 'tail1',
      leaseId: 'l1',
    });
    harness.repos.settlement.findOne.mockResolvedValue({
      id: 's1',
      checkoutId: 'c1',
      status: SettlementStatus.SETTLED,
    });
    harness.repos.depositTransaction.find.mockResolvedValue([
      {
        id: 'tx1',
        depositId: 'd1',
        type: DepositTransactionType.REFUND,
        amount: 1000,
        method: 'BANK_TRANSFER',
        checkoutId: 'c1',
      },
    ]);
    harness.repos.lease.findOne.mockResolvedValue(
      buildLease({
        status: LeaseStatus.TERMINATED,
        endDate: utc('2099-12-31'),
      }),
    );

    await service.void('c1', '结算金额算错', 'u1', CHECKOUT_ALL_ACCESS);

    expect(harness.repos.settlement.update).toHaveBeenCalledWith('s1', {
      status: SettlementStatus.VOID,
      voidedAt: expect.any(Date),
      voidReason: '结算金额算错',
    });
    expect(harness.repos.checkout.update).toHaveBeenCalledWith('c1', {
      status: CheckoutStatus.VOID,
    });
    // 结算账单强制作废：条目清零、状态 VOID、总额清零
    expect(harness.repos.billItem.update).toHaveBeenCalledWith(
      { billId: 'tail1' },
      { amount: 0 },
    );
    expect(harness.repos.bill.update).toHaveBeenCalledWith('tail1', {
      status: 'VOID',
      totalAmount: 0,
    });
    // 押金退付流水负冲统一委托押金服务
    expect(harness.depositService.reverseCheckoutRefunds).toHaveBeenCalledWith(
      'c1',
      expect.anything(),
    );
    // 租约回退 ACTIVE（结束日在未来）、清空终止时间
    expect(harness.repos.lease.update).toHaveBeenCalledWith('l1', {
      status: LeaseStatus.ACTIVE,
      terminatedAt: null,
    });
    // 房间从退租整备回退为在租，并清空本次空置起点
    expect(harness.repos.room.update).toHaveBeenCalledWith(
      { id: 'r1', status: 'PREPARING' },
      { status: 'OCCUPIED', vacantSince: null },
    );
  });

  it('作废时委托押金服务统一负冲退付流水', async () => {
    harness.repos.checkout.findOne
      .mockResolvedValueOnce({
        id: 'c1',
        leaseId: 'l1',
        status: CheckoutStatus.SETTLED,
      })
      .mockResolvedValueOnce({ id: 'c1', leaseId: 'l1' });
    harness.repos.settlement.findOne.mockResolvedValue(null);
    harness.repos.depositTransaction.find.mockResolvedValue([
      {
        id: 'tx1',
        depositId: 'd1',
        type: DepositTransactionType.REFUND,
        amount: -1000,
        checkoutId: 'c1',
      },
    ]);
    harness.repos.lease.findOne.mockResolvedValue(
      buildLease({
        status: LeaseStatus.TERMINATED,
        endDate: utc('2099-12-31'),
      }),
    );

    await service.void('c1', '重算', 'u1', CHECKOUT_ALL_ACCESS);
    expect(harness.depositService.reverseCheckoutRefunds).toHaveBeenCalledWith(
      'c1',
      expect.anything(),
    );
  });

  it('结束日已过：租约回退 EXPIRED', async () => {
    harness.repos.checkout.findOne
      .mockResolvedValueOnce({
        id: 'c1',
        leaseId: 'l1',
        status: CheckoutStatus.SETTLED,
      })
      .mockResolvedValueOnce({ id: 'c1', leaseId: 'l1' });
    harness.repos.settlement.findOne.mockResolvedValue(null);
    harness.repos.depositTransaction.find.mockResolvedValue([]);
    harness.repos.lease.findOne.mockResolvedValue(
      buildLease({
        status: LeaseStatus.TERMINATED,
        endDate: utc('2000-01-01'),
      }),
    );

    await service.void('c1', '重算', 'u1', CHECKOUT_ALL_ACCESS);
    expect(harness.repos.lease.update).toHaveBeenCalledWith('l1', {
      status: 'EXPIRED',
      terminatedAt: null,
    });
  });

  it('待结算（发起退租未结算）与已结算的验收单都可以作废；已作废不可重复作废', async () => {
    // 待结算：无结算单/账单，仅回退租约与房间
    harness.repos.checkout.findOne.mockResolvedValue({
      id: 'c1',
      leaseId: 'l1',
      status: CheckoutStatus.INSPECTED,
    });
    harness.repos.settlement.findOne.mockResolvedValue(null);
    harness.repos.depositTransaction.find.mockResolvedValue([]);
    // 退租中作废：租约回退生效，房间本就占用无需回退
    harness.repos.lease.findOne.mockResolvedValue({
      id: 'l1',
      status: LeaseStatus.TERMINATING,
      endDate: null,
      roomId: 'r1',
    });
    await expect(
      service.void('c1', '取消退租', 'u1', CHECKOUT_ALL_ACCESS),
    ).resolves.toBeTruthy();
    // 待结算作废：验收单置 VOID（结算单/账单不存在）
    expect(harness.repos.checkout.update).toHaveBeenCalledWith('c1', {
      status: CheckoutStatus.VOID,
    });
    expect(harness.repos.lease.update).toHaveBeenCalledWith('l1', {
      status: LeaseStatus.ACTIVE,
      terminatedAt: null,
    });
    expect(harness.repos.room.update).not.toHaveBeenCalled();

    // 已作废：拒绝重复作废
    harness.repos.checkout.findOne.mockResolvedValue({
      id: 'c1',
      status: CheckoutStatus.VOID,
    });
    await expect(
      service.void('c1', 'test', 'u1', CHECKOUT_ALL_ACCESS),
    ).rejects.toThrow(BadRequestException);
  });

  it('房东侧：本次终止已有付款时拒绝作废', async () => {
    harness.repos.checkout.findOne.mockResolvedValue({
      id: 'c1',
      masterLeaseId: 'ml1',
      status: CheckoutStatus.SETTLED,
      createdAt: utc('2026-01-01'),
    });
    harness.repos.settlement.findOne.mockResolvedValue(null);
    harness.repos.masterLease.findOne.mockResolvedValue({
      id: 'ml1',
      apartmentId: 'a1',
      status: MasterLeaseStatus.TERMINATED,
      endDate: utc('2099-12-31'),
    });
    harness.repos.disbursement.findOne.mockResolvedValue({ id: 'd1' });

    await expect(
      service.void('c1', '重算', 'u1', CHECKOUT_ALL_ACCESS),
    ).rejects.toThrow('本次退房已发生付款或押金清算，不能作废');
    expect(
      harness.apartmentsService.setCurrentMasterLease,
    ).not.toHaveBeenCalled();
  });

  it('房东侧：合同回退生效并恢复当前合同指针', async () => {
    harness.repos.checkout.findOne
      .mockResolvedValueOnce({
        id: 'c1',
        masterLeaseId: 'ml1',
        status: CheckoutStatus.SETTLED,
      })
      .mockResolvedValueOnce({ id: 'c1', masterLeaseId: 'ml1' });
    harness.repos.settlement.findOne.mockResolvedValue(null);
    const masterLeaseRepoUpdate = jest.fn();
    harness.repos.masterLease.findOne.mockResolvedValue({
      id: 'ml1',
      apartmentId: 'a1',
      status: MasterLeaseStatus.TERMINATED,
      endDate: utc('2099-12-31'),
    });
    harness.repos.masterLease.update.mockImplementation(masterLeaseRepoUpdate);

    await service.void('c1', '重算', 'u1', CHECKOUT_ALL_ACCESS);

    expect(masterLeaseRepoUpdate).toHaveBeenCalledWith('ml1', {
      status: MasterLeaseStatus.ACTIVE,
      terminatedAt: null,
    });
    expect(
      harness.apartmentsService.setCurrentMasterLease,
    ).toHaveBeenCalledWith('a1', 'ml1', expect.anything());
  });
});
