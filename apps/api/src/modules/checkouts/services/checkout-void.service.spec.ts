import { RoomStatus } from '../../apartments/entities/room.entity';
import { MasterLeaseStatus } from '../../master-leases/entities/master-lease.entity';
import { CheckoutStatus } from '../entities/checkout.entity';
import { CheckoutVoidService } from './checkout-void.service';
import { CHECKOUT_ALL_ACCESS } from './checkout-access';
import {
  CheckoutTestHarness,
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

  it('历史待结算租客验收单不通过作废入口处理', async () => {
    harness.repos.checkout.findOne.mockResolvedValue({
      id: 'c1',
      leaseId: 'l1',
      status: CheckoutStatus.INSPECTED,
    });
    await expect(
      service.void('c1', '取消退租', 'u1', CHECKOUT_ALL_ACCESS),
    ).rejects.toThrow('仅已结算的租客验收单可以作废');
    expect(harness.repos.checkout.update).not.toHaveBeenCalled();
    expect(harness.repos.lease.update).not.toHaveBeenCalled();
    expect(harness.repos.settlement.update).not.toHaveBeenCalled();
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
      harness.apartmentsService.restoreCurrentMasterLease,
    ).not.toHaveBeenCalled();
    expect(
      harness.apartmentsService.updateStatusFromMasterLease,
    ).not.toHaveBeenCalled();
    expect(harness.repos.settlement.update).not.toHaveBeenCalled();
    expect(harness.repos.checkout.update).not.toHaveBeenCalled();
  });

  it('房东侧：未终止合同拒绝恢复且不产生部分 VOID', async () => {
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
      status: MasterLeaseStatus.EXPIRED,
      endDate: utc('2099-12-31'),
    });

    await expect(
      service.void('c1', '重算', 'u1', CHECKOUT_ALL_ACCESS),
    ).rejects.toThrow('合同当前不允许恢复，不能作废退房');

    expect(harness.repos.masterLease.update).not.toHaveBeenCalled();
    expect(harness.repos.settlement.update).not.toHaveBeenCalled();
    expect(harness.repos.checkout.update).not.toHaveBeenCalled();
    expect(
      harness.apartmentsService.restoreCurrentMasterLease,
    ).not.toHaveBeenCalled();
    expect(
      harness.apartmentsService.updateStatusFromMasterLease,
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
    harness.repos.masterLease.findOne.mockResolvedValue({
      id: 'ml1',
      apartmentId: 'a1',
      status: MasterLeaseStatus.TERMINATED,
      endDate: utc('2099-12-31'),
    });

    await service.void('c1', '重算', 'u1', CHECKOUT_ALL_ACCESS);

    expect(harness.repos.masterLease.update).toHaveBeenCalledWith(
      { id: 'ml1', status: MasterLeaseStatus.TERMINATED },
      {
        status: MasterLeaseStatus.ACTIVE,
        isTerminating: false,
        terminatedAt: null,
      },
    );
    expect(
      harness.apartmentsService.restoreCurrentMasterLease,
    ).toHaveBeenCalledWith('a1', 'ml1', expect.anything());
    expect(
      harness.apartmentsService.updateStatusFromMasterLease,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'ml1',
        apartmentId: 'a1',
        status: MasterLeaseStatus.ACTIVE,
        isTerminating: false,
        terminatedAt: null,
      }),
      expect.anything(),
    );
    expect(harness.repos.room.update).toHaveBeenCalledWith(
      { apartmentId: 'a1', status: RoomStatus.EXITED },
      { status: RoomStatus.VACANT, vacantSince: expect.any(Date) },
    );
  });
});
